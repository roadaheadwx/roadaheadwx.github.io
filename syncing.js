// Sync for saved places and drives: what is sent of each, the window for the code, and when to sync. sync.js does the work, worker/sync.js keeps the encrypted drives
"use strict";
(() => {
const SERVICE = "https://roadahead-sync.snowstakeofficial.workers.dev/", { el, kept, keep } = ahead, D = drive, APP = window.RoadAheadApp; if (APP?.car?.()) return;
const button = (textContent, onclick, more) => el("button", { className: "pill", textContent, onclick, ...more }), whole = Math.round, tenth = v => Math.round(v * 10) / 10; let mine = null, state = "", at = null, note = "", large = [], timer = 0, working = false; const spots = planner.spots, { pack: packSpots, apply: applySpots, fits } = createDriveSync.places;

// ---- A drive as it is sent: the plan and the chosen route, without forecast, reports and kept map, which each device gets for itself. Packing what was unpacked gives the same again
function pack(d) {
  const r = d.routes[d.pick]; return { id: d.id, name: d.name, places: d.places, stays: d.stays, start: d.now ? null : d.start, avoid: d.avoid ?? [], route: { shape: D.encode(r.shape), turns: r.turns.map(q => [q.i, tenth(r.sec[q.i]), q.type, q.text, q.soon, q.now, q.after, q.streets, q.exit, q.to]), ends: r.ends.map(whole), time: tenth(r.time), title: r.title, limits: (r.limits ?? []).map(l => l.map(whole)), names: (r.names ?? []).map(([a, b, n]) => [whole(a), whole(b), n]), local: !!r.local }, edited: d.at, ...(d.folder && { folder: d.folder }), ...(d.commute && { commute: commute.clean(d.commute) }) };
}
function unpack(p, old) {
  const q = p.route, shape = D.decode(q.shape), cum = [0]; for (let i = 1; i < shape.length; i++) cum.push(cum[i - 1] + D.meters(shape[i - 1], shape[i])); const sec = new Array(shape.length).fill(0), marks = [...q.turns.map(t => [t[0], t[1]]), [shape.length - 1, q.time]]; for (let k = 0; k < marks.length - 1; k++) { const [a, s] = marks[k], [b, e] = marks[k + 1], span = cum[b] - cum[a]; for (let i = a; i <= b; i++) sec[i] = s + (span ? (cum[i] - cum[a]) / span : i === b ? 1 : 0) * (e - s) }
  const r = { shape, cum, sec, turns: q.turns.map(([i, , type, text, soon, now, after, streets, exit, to]) => ({ i, d: cum[i], type, text, soon, now, after, streets, exit, to })), ends: q.ends, length: cum.at(-1), time: q.time, title: q.title, ...(q.limits.length && { limits: q.limits }), ...(q.names.length && { names: q.names }), ...(q.local && { local: true }) }, was = old?.routes[old.pick], same = was && D.encode(was.shape) === q.shape;
  return { id: p.id, name: p.name, places: p.places, stays: p.stays, start: p.start ?? Date.now(), now: p.start === null, avoid: p.avoid, routes: same ? old.routes : [r], pick: same ? old.pick : 0, map: same ? old.map ?? null : null, at: p.edited, ...(p.folder && { folder: p.folder }), ...(p.commute && { commute: { ...(same ? old.commute : { notify: old?.commute?.notify }), ...commute.clean(p.commute) } }) };
}
const load = async () => { mine = (await keeping.all()).map(pack) };
async function write({ put, drop }) { for (const id of drop) await keeping.drop(id, true); for (const p of put) { const old = await keeping.get(p.id), d = unpack(p, old); if (old?.map && !d.map) await keeping.drop(p.id, true); await keeping.put(d, true) } document.dispatchEvent(new Event("synced")) }
function apply(what) { const by = new Map((mine ?? []).map(p => [p.id, p])); for (const p of what.put) by.set(p.id, p); for (const id of what.drop) by.delete(id); mine = [...by.values()]; writing = writing.then(() => write(what)).catch(() => {}) }
let writing = Promise.resolve();

const box = el("dialog", { id: "syncer" }); document.body.append(box); const count = () => [spots.read().places.length, mine?.length ?? 0];
const text = () => !syncer.code() ? "Saved on this device only." : state === "busy" ? "Syncing…" : state === "failed" ? "Your last changes are not synced yet." : state === "large" ? `Too large to sync: ${large.join(", ")}.` : at ? `Synced ${at.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}.` : "Sync is on.";
const plain = p => { const { edited, ...rest } = p; return JSON.stringify(rest) }, parts = [["", []], ["", []]];   // how the drives and the places stand
function heard(i, s, more) {
  if (s === "gone") { parts[0] = parts[1] = ["", []]; state = s; note = "The synced copy was deleted on another device. What you saved is still here."; tell(); if (box.open) draw(); return }
  parts[i] = [s, more instanceof Array ? more : []]; const all = parts.map(p => p[0]); state = ["busy", "failed", "large"].find(q => all.includes(q)) ?? s; large = parts.flatMap(p => p[1]); if (all.every(q => q === "done" || q === "large")) at = new Date(); tell();
}
const drives = createDriveSync({ url: SERVICE, storage: localStorage, read: () => mine, apply, plain, report: (s, more) => heard(0, s, more) });
let known = "", applying = false; const kept4 = () => JSON.stringify(packSpots(spots.read()));
const others = createDriveSync({ url: SERVICE, storage: localStorage, kind: "places", copies: false, fits, plain, read: () => localStorage.getItem("roadahead-places") ? packSpots(spots.read()) : null, report: (s, more) => heard(1, s, more), apply(what) {
  let one = false; applying = true; try { if (!spots.change(v => { one = applySpots(v, what) })) throw Error("no room") } finally { applying = false } known = kept4(); if (one) soon();
} });
/** Both, one after the other: without the drives there is no code any more */
const also = async take => { if (drives.code()) await others.sync(take) }, wait = () => { parts[0] = ["busy", []]; parts[1] = ["busy", []] };
const syncer = { code: drives.code, tidy: drives.tidy, peek: drives.peek, stop: drives.stop, erase: drives.erase,
  async sync() { if (!drives.code()) return; wait(); await drives.sync(); await also() },
  async create() { wait(); await drives.create(); await also() },
  async join(text, replace) { wait(); if (!await drives.join(text, replace)) return false; await also(!!replace); return true } };
function tell() { for (const e of document.querySelectorAll(".syncsay")) e.textContent = text(); for (const e of document.querySelectorAll(".syncrow")) e.dataset.s = syncer.code() ? state : "" }
function row() {   // what opens the window, with how it stands
  const b = el("button", { type: "button", className: "syncrow", innerHTML: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11a8 8 0 0 0-14.3-4M4 13a8 8 0 0 0 14.3 4"/><path d="M5 2.8V7.2h4.4M19 21.2v-4.4h-4.4"/></svg>', onclick: () => open() });
  b.dataset.s = syncer.code() ? state : ""; b.append(el("span", {}, el("b", { textContent: "Sync" }), el("small", { className: "syncsay", textContent: text() }))); return b;
}
async function during(work) { if (working) return; working = true; box.classList.add("wait"); try { await work() } catch { say("Could not reach the sync service. Try again in a moment.") } working = false; box.classList.remove("wait"); soon() }
function say(t) { note = t; const p = box.querySelector(".note"); if (p) p.textContent = t }
async function copy(what, name) { try { await navigator.clipboard.writeText(what); say(`${name} copied.`) } catch { box.querySelector("input")?.select(); say("Copying is blocked here. Select the code and copy it.") } }
const routes = ([p, d]) => [p && (p === 1 ? "1 place" : `${p} places`), d && (d === 1 ? "1 drive" : `${d} drives`)].filter(Boolean).join(" and ");
function draw(offered = "") {
  const code = syncer.code(), end = [el("p", { className: "note", role: "status", textContent: note }), el("div", { className: "shut" }, button("Close", () => box.close()))], head = el("h2", { id: "synctitle", textContent: "Sync your places and drives" });
  if (code && !offered) {
    const erase = button("Delete the synced copy", () => { if (erase.textContent !== "Really delete?") { erase.textContent = "Really delete?"; return } during(async () => { await syncer.erase(); note = "Deleted. What you saved is still on this device."; draw() }) });
    box.replaceChildren(head, el("p", { className: "syncsay", textContent: text() }), el("label", {}, "Your sync code", el("input", { value: code, readOnly: true, onfocus: e => e.target.select() })), el("div", { className: "acts" }, button("Copy code", () => copy(syncer.code(), "Code")), button("Copy link", () => copy(`https://roadaheadwx.github.io/#sync=${syncer.code()}`, "Link"))),
      el("p", { className: "soft", textContent: "Enter the code on your other device, or open the link there. Anyone with it can see and change what you saved." }), el("div", { className: "acts" }, button("Stop on this device", () => { syncer.stop(); note = "Sync is off on this device. What you saved is still here."; draw() }), erase), ...end); return;
  }
  const field = el("input", { value: offered, placeholder: "XXXXX-XXXXX-XXXXX-XXXXX-XXXXX-X", autocomplete: "off", autocapitalize: "characters", spellcheck: false, enterKeyHint: "done" });
  const join = async replace => { if (await syncer.join(field.value, replace)) { note = state === "failed" ? "Sync is on, but not everything could be loaded yet." : ""; draw() } else say("That code is no longer there.") };
  const use = el("form", { onsubmit(e) { e.preventDefault(); during(async () => {
    if (!syncer.tidy(field.value)) return say("That is not a complete code. It has 26 letters and numbers."); say("Looking…"); const theirs = await syncer.peek(field.value); if (!theirs) return say("Nothing has that code. Check it against your other device.");
    const n = count(); if (!routes(n)) return join(false); say("");
    box.replaceChildren(head, el("p", { textContent: `This device has ${routes(n)} of its own.` }), button("Keep them too", () => during(() => join(false))), button("Use only what is synced", () => during(() => join(true))), el("p", { className: "soft", textContent: `The second choice deletes the ${routes(n)} on this device.` }), ...end);
  }) } }, el("label", {}, "Sync code from your other device", field), el("div", { className: "acts" }, el("button", { className: "pill", textContent: "Use this code" })));
  box.replaceChildren(head, ...(offered ? [] : [el("p", { textContent: "Keeps your places and drives the same on your phone and computer, without an account. They are encrypted before they leave this device." }), button("Create a sync code", () => during(async () => { say("Creating…"); await syncer.create(); note = ""; draw() }), { className: "pill main" })]), use, ...end);
}
function open(offered) { note = ""; draw(offered); if (!box.open) box.showModal() }
const now = () => syncer.code() && !working ? writing.then(load).then(() => syncer.sync()) : Promise.resolve();
function soon() { if (!syncer.code()) { load().catch(() => {}); return } clearTimeout(timer); timer = setTimeout(() => { timer = 0; now() }, 1500) }
document.addEventListener("drives", soon); document.addEventListener("spots", () => { if (applying) return; const k = kept4(); if (k !== known) { known = k; soon() } }); addEventListener("online", soon); document.addEventListener("visibilitychange", () => { if (document.hidden && !timer) return; clearTimeout(timer); timer = 0; now() });
// A link with a code: it leaves the address at once
function linked() { const m = /^#sync=(.+)$/.exec(location.hash); if (!m) return; history.replaceState(null, "", location.pathname + location.search); let c = ""; try { c = decodeURIComponent(m[1]) } catch {} open(syncer.tidy(c) && syncer.tidy(c) === syncer.tidy(syncer.code() || "") ? undefined : c) }
/** The button is there once the service has answered */
async function begin() {
  known = kept4(); await load().catch(() => {}); if (!kept.sync && !syncer.code()) try { const r = await fetch(SERVICE, { headers: { "X-Code": "0".repeat(64) }, cache: "no-store", signal: AbortSignal.timeout(8000) }); if (r.status !== 404) return; kept.sync = true; keep() } catch { return }
  document.getElementById("foot").prepend(row()); { const say = el("small"), b = el("button", { type: "button", className: "offline", onclick: () => { ahead.menu(false); open() } }, el("span", {}, "Sync", say)), panel = document.getElementById("settings"), tell = () => { say.textContent = syncer.code() ? "On" : "Off" }; b.insertAdjacentHTML("afterbegin", '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11a8 8 0 0 0-14.5-3.5L4 9M4 4.5V9h4.5M4 13a8 8 0 0 0 14.5 3.5L20 15M20 19.5V15h-4.5"/></svg>'); document.getElementById("also").append(b); tell(); new MutationObserver(tell).observe(panel, { attributes: true, attributeFilter: ["hidden"] }) }   // also in the settings
  window.syncing.row = () => [row()]; document.dispatchEvent(new Event("synced")); addEventListener("hashchange", linked); linked(); syncer.sync();
}
window.syncing = { pack, unpack, row: () => [], now, syncer, others }; begin();
})();
