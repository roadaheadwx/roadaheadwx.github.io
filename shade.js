// Which roads lie in the shade of the hills: from the heights of the ground (the terrain data of the other apps), the time of year and the place
"use strict";
(root => {
const RAD = Math.PI / 180, Z = 10, SIDE = 256, FAR = 100;   // pixels of about 100 m; hills up to 10 km away
const pixel = (lon, lat) => { const n = 2 ** Z * SIDE; return [(lon + 180) / 360 * n, (1 - Math.asinh(Math.tan(lat * RAD)) / Math.PI) / 2 * n] };
/** Where the sun stands through a day, every hour: [height, direction from north] in radians */
function suns(lat, t) {
  const day = (t - Date.UTC(new Date(t).getUTCFullYear(), 0, 1)) / 864e5, tilt = -23.44 * RAD * Math.cos(2 * Math.PI * (day + 10) / 365), p = lat * RAD, out = [];
  for (let h = -120; h <= 120; h += 15) { const a = h * RAD, e = Math.asin(Math.sin(p) * Math.sin(tilt) + Math.cos(p) * Math.cos(tilt) * Math.cos(a)); if (e > .02) out.push([e, Math.atan2(-Math.sin(a) * Math.cos(tilt), Math.sin(tilt) * Math.cos(p) - Math.cos(tilt) * Math.sin(p) * Math.cos(a))]) }
  return out;
}
/** The share of a clear day's sun that reaches a place, 0 to 1. height(x, y): meters at a pixel, NaN where not known */
function lit(height, x, y, sky, meters) {
  const from = height(x, y) + 3; if (from !== from) return 1; let some = 0, all = 0;
  for (const [e, a] of sky) { const up = Math.tan(e), dx = Math.sin(a), dy = -Math.cos(a); let free = 1; for (let d = 1.5; d < FAR; d *= 1.15) if (height(x + dx * d, y + dy * d) - from > up * d * meters) { free = 0; break } all += Math.sin(e); some += free * Math.sin(e) }
  return all ? some / all : 0;
}
const tiles = new Map();
function ground(k) {
  let had = tiles.get(k); if (had) return had;
  had = (async () => { const r = await fetch(`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${Z}/${k}.png`, { signal: AbortSignal.timeout(15000) }); if (!r.ok) throw Error(r.status); const m = await createImageBitmap(await r.blob(), { colorSpaceConversion: "none", premultiplyAlpha: "none" }), c = new OffscreenCanvas(SIDE, SIDE).getContext("2d", { willReadFrequently: true }); c.drawImage(m, 0, 0); m.close(); const d = c.getImageData(0, 0, SIDE, SIDE).data, h = new Float32Array(SIDE * SIDE); for (let i = 0; i < h.length; i++) h[i] = d[i * 4] * 256 + d[i * 4 + 1] + d[i * 4 + 2] / 256 - 32768; return h })();
  had.catch(() => tiles.delete(k)); tiles.set(k, had); if (tiles.size > 60) tiles.delete(tiles.keys().next().value); return had;
}
/** For a view [w, s, e, n]: (lon, lat) → is it in the shade most of the day? */
async function over([w, s, e, n], t = Date.now()) {
  const [x0, y0] = pixel(w, n).map(v => Math.floor((v - FAR) / SIDE)), [x1, y1] = pixel(e, s).map(v => Math.floor((v + FAR) / SIDE)), got = new Map(), want = []; for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) want.push(x + "/" + y); if (want.length > 36) throw Error("too wide");
  await Promise.all(want.map(async k => got.set(k, await ground(k)))); const height = (x, y) => got.get(Math.floor(x / SIDE) + "/" + Math.floor(y / SIDE))?.[(Math.floor(y) & 255) * SIDE + (Math.floor(x) & 255)] ?? NaN, sky = suns((s + n) / 2, t), meters = 156543 * Math.cos((s + n) / 2 * RAD) / 2 ** Z, known = new Map();
  return (lon, lat) => { const [x, y] = pixel(lon, lat).map(Math.floor), k = x + "/" + y; let v = known.get(k); if (v === undefined) known.set(k, v = lit(height, x, y, sky, meters) < .5); return v };
}
root.shade = { suns, lit, over };
})(globalThis);
