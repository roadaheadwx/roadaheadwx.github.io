// Makes lies.gz from NOAA's National Blend of Models: node liesmake.js out.gz [the last lies.gz, a file or an address]. Each hour of the past comes from the forecast made an hour before it, older rain and snow from sums of 6 hours
"use strict"; require("./forecast.js"); require("./lies.js"); const fs = require("fs"), zlib = require("zlib"), FC = forecast, H = 36e5, NBM = "https://noaa-nbm-pds.s3.amazonaws.com/", [, , out, last] = process.argv;
const iso = t => new Date(t).toISOString(), get = async (url, tries = 3) => { for (let k = 1; ; k++) try { const r = await fetch(url, { signal: AbortSignal.timeout(40000) }); if (r.status === 404) return null; if (!r.ok) throw Error(`${r.status} ${url}`); return Buffer.from(await r.arrayBuffer()) } catch (e) { if (k >= tries) throw e; await new Promise(f => setTimeout(f, k * 1500)) } };
let versions = []; const known = new Map();
async function file(area, what, run, t) {   // null where NOAA has none
  const d = iso(run); for (const v of known.has(area) ? [known.get(area), ...versions] : versions) { const b = await get(`${NBM}${v}/${area}/${d.slice(0, 10).replaceAll("-", "/")}/${d.slice(11, 13)}00/${what}/${v}_${area}_${what}_${encodeURIComponent(d.slice(0, 16))}_${encodeURIComponent(iso(t).slice(0, 16))}.tif`); if (b) { known.set(area, v); return b } } return null;
}
function numbers(b) {
  const buffer = b.buffer.slice(b.byteOffset, b.byteOffset + b.length), h = FC.head(buffer), v = new Float32Array(h.cols * h.rows).fill(NaN), across = Math.ceil(h.cols / h.wide);
  h.starts.forEach((s, i) => { if (!h.sizes[i]) return; const q = FC.block(h, new Uint8Array(buffer, s, h.sizes[i])), x0 = i % across * h.wide, y0 = Math.floor(i / across) * h.high; for (let y = 0; y < h.high && y0 + y < h.rows; y++) for (let x = 0; x < h.wide && x0 + x < h.cols; x++) { const n = q[y * h.wide + x]; if (n !== undefined && n !== h.none && n > -9000) v[(y0 + y) * h.cols + x0 + x] = n } }); return { h, v };
}
async function make(area, t) {
  const now = await file(area, "temp", t - H, t), depth = await file(area, "snowdepth", t - H, t); if (!now || !depth) return null; const { h, v: temp } = numbers(now), size = temp.length, zero = () => new Float32Array(size), snow24 = zero(), older = zero(), rain24 = zero(), rain3 = zero(); let missed = 0;
  const add = (...sums) => v => { for (const s of sums) for (let i = 0; i < size; i++) if (v[i] === v[i]) s[i] += v[i] }, jobs = [], six = 6 * H, e = Math.floor(t / six) * six, f = Math.floor((t - 24 * H) / six) * six;   // the water of 18 to 23 hours; the older snow goes back 66 to 71
  for (let q = t; q > f; q -= H) jobs.push(["snowamt01", q, 1, add(q > t - 24 * H ? snow24 : older)]); for (let k = 0; k < 7; k++) jobs.push(["snowamt06", f - k * six, 6, add(older)]);
  for (let q = t; q > Math.min(e, t - 3 * H); q -= H) jobs.push(["qpf01", q, 1, add(...(q > e ? [rain24] : []), ...(q > t - 3 * H ? [rain3] : []))]); for (let k = 0; k < 3; k++) jobs.push(["qpf06", e - k * six, 6, add(rain24)]);
  const count = jobs.length; await Promise.all(Array.from({ length: 6 }, async () => { while (jobs.length) { const [what, end, long, use] = jobs.shift(); let b = null; try { b = await file(area, what, end - long * H, end) } catch {} if (b) use(numbers(b).v); else { missed++; console.log("missed", area, what, iso(end)) } } })); if (missed > count / 10) throw Error(`${area}: ${missed} of ${count} files missing`);
  const deep = numbers(depth).v, code = new Uint8Array(size), left = new Uint8Array(size); for (let i = 0; i < size; i++) { const c = lies.judge({ now: temp[i], snow24: snow24[i], rain24: rain24[i], rain3: rain3[i], older: older[i], deep: deep[i] }); code[i] = c === c ? c : 3; left[i] = lies.left({ now: temp[i], deep: deep[i] }) ? 1 : 0 }
  const grid = n => ({ cols: Math.ceil(h.cols / n), rows: Math.ceil(h.rows / n), tie: h.tie, step: h.step.map(s => s * n) }), each = (n, one) => { const g = grid(n), o = []; for (let y = 0; y < g.rows; y++) for (let x = 0; x < g.cols; x++) { const l = []; for (let r = y * n; r < Math.min(h.rows, y * n + n); r++) for (let c = x * n; c < Math.min(h.cols, x * n + n); c++) l.push(r * h.cols + c); o.push(one(l)) } return o };
  const mean = v => l => { const q = l.map(i => v[i]).filter(x => x === x); return q.length ? q.reduce((a, b) => a + b, 0) / q.length : NaN };
  return { grid: grid(lies.FINE), wide: grid(lies.WIDE), code: Uint8Array.from(each(lies.FINE, l => { const n = [0, 0, 0, 0]; for (const i of l) n[code[i]]++; return n[2] * 2 >= l.length ? 2 : (n[1] + n[2]) * 2 >= l.length ? 1 : n[3] === l.length ? 3 : 0 })), temp: each(lies.WIDE, mean(temp)), snow: each(lies.WIDE, mean(snow24)), rain: each(lies.WIDE, mean(rain24)), deep: each(lies.WIDE, mean(deep)), left: Uint8Array.from(each(lies.FINE, l => l.reduce((s, i) => s + left[i], 0) * 2 >= l.length ? 1 : 0)) };
}
(async () => {
  let old = null; if (last) try { const b = /^https:/.test(last) ? await get(last, 2) : fs.readFileSync(last); const m = b && lies.unpack(new Uint8Array(zlib.gunzipSync(b))); old = b && { b, t: m.areas.conus?.left ? m.t : 0 } } catch {} const keep = () => { if (old) fs.writeFileSync(out, old.b) }, top = Math.floor(Date.now() / H) * H; setTimeout(() => { keep(); console.log("not made: too slow"); process.exit() }, 15e4).unref();   // the reports do not wait longer
  if (old?.t >= top) { keep(); return console.log("already made:", iso(old.t)) }
  try {
    versions = FC.versions((await get(`${NBM}?list-type=2&delimiter=/`)).toString()).map(v => v.slice(0, -1)).slice(0, 2);
    for (let t = top; t > top - 5 * H; t -= H) { if (old?.t >= t) { keep(); return console.log("nothing newer than", iso(old.t)) } const conus = await make("conus", t); if (!conus) continue; let alaska = null; try { alaska = await make("alaska", t) } catch (e) { console.log(e.message) } const packed = zlib.gzipSync(lies.pack(t, { conus, ...(alaska && { alaska }) }), { level: 9 }); fs.writeFileSync(out, packed); return console.log("made", iso(t), Math.round(packed.length / 1024), "KB") }
    throw Error("no new hours");
  } catch (e) { keep(); console.log("not made:", e.message, old ? "the last one stays" : "") }   // the reports go out without it
})();
