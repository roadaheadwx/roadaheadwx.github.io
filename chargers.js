// Fast chargers for electric cars, in the place of gas stations where the reader drives one. From the list of the Alternative Fuels Data Center (US and Canada), which chargersmake.js packs into chargers.json. The first part has no page parts, so that Node can test it
"use strict";
(root => {
const PLUGS = [["ccs", "CCS", 1], ["nacs", "NACS (Tesla)", 2], ["chademo", "CHAdeMO", 4]], bits = { ccs: 1, nacs: 2, chademo: 4 }, RAD = Math.PI / 180;
/** The file as places: [{ kind, name, what, more, find, lon, lat, plugs, kw, ports }] */
function read(file) { let x = 0, y = 0; return file.list.map(([dx, dy, net, kw, ports, plugs, name, more]) => { x += dx; y += dy; const by = file.nets[net]; return { kind: "charge", name: by || name, what: [kw ? `up to ${kw} kW` : "", `${ports} ${ports === 1 ? "charger" : "chargers"}`, PLUGS.filter(p => plugs & p[2]).map(p => p[1].split(" ")[0]).join(" and ")].filter(Boolean).join(", "), more: [by && name, more].filter(Boolean).join(", "), find: by === "Tesla Supercharger" ? by : by ? `${by} charging station` : "EV charging station", lon: x / 1e5, lat: y / 1e5, plugs, kw, ports } }) }
const fits = (list, plug) => bits[plug] ? list.filter(q => q.plugs & bits[plug]) : list;
/** Those that can lie by the route: in the squares of a tenth of a degree that it passes, and the ones around them */
function close(r, d, list) { const on = new Set(), far = d + 48e4; for (let i = 0; i < r.shape.length; i++) { if (r.cum[i] < d - 5000) continue; if (r.cum[i] > far) break; const a = r.shape[Math.max(0, i - 1)], b = r.shape[i], n = Math.ceil(Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])) / .08) || 1; for (let k = 0; k <= n; k++) { const x = Math.floor((a[0] + (b[0] - a[0]) * k / n) * 10), y = Math.floor((a[1] + (b[1] - a[1]) * k / n) * 10); for (let u = -1; u < 2; u++) for (let v = -1; v < 2; v++) on.add(`${x + u}/${y + v}`) } } return list.filter(q => on.has(`${Math.floor(q.lon * 10)}/${Math.floor(q.lat * 10)}`)) }
root.chargers = { PLUGS, read, fits, close };
if (typeof document === "undefined") return;
let file = null;
/** All of them that fit the car */
root.chargers.load = async () => { file ??= fetch("chargers.json").then(r => { if (!r.ok) throw Error(r.status); return r.json() }).then(read).catch(e => { file = null; throw e }); return fits(await file, root.chargers.plug?.()) };
})(globalThis);
