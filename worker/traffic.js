// Cloudflare Worker "roadahead-traffic": the traffic of the states whose feeds want a key, read at most every two minutes and handed out as { made, now: { id: [value, time] }, missing }.
// /ca and /mn: the sensors of California and Minnesota, which want no key but may not be read by a page: { made, now: [{ at, v: { station: mph } }], missing }
// Its secrets: KEY_COLORADO, KEY_UTAH, KEY_OREGON, KEY_WASHINGTON, KEY_OHIO. A key is in no answer and in no message. The file to upload is made by worker/build.sh, which puts ../traffic.js, with the readers, before this
const PAGES = ["https://roadaheadwx.github.io", "https://appassets.androidplatform.net"], HOLD = 120, NOW = "https://traffic.invalid/now";
const FEEDS = { CO: ["KEY_COLORADO", k => `https://data.cotrip.org/api/v1/destinations?apiKey=${k}&limit=1000`], UT: ["KEY_UTAH", k => `https://www.udottraffic.utah.gov/api/v2/get/messagesigns?key=${k}&format=json`], OR: ["KEY_OREGON", k => `https://api.odot.state.or.us/tripcheck/TrafficDetector/Roadway?subscription-key=${k}`], WA: ["KEY_WASHINGTON", k => `https://wsdot.wa.gov/traffic/api/TravelTimes/TravelTimesREST.svc/GetTravelTimesAsJson?AccessCode=${k}`], OH: ["KEY_OHIO", () => "https://publicapi.ohgo.com/api/v1/digital-signs?page-all=true", k => ({ Authorization: `APIKEY ${k}` })] };
const PEMS = [3, 4, 5, 6, 7, 8, 10, 11, 12], read = async (url, get) => { const r = await get(url, { headers: { "User-Agent": "road-reports-collector" }, signal: AbortSignal.timeout(15000) }); if (!r.ok) throw 0; return r };
const OPEN = {
  ca: get => PEMS.map(async d => globalThis.traffic.READ.CA(await (await read(`https://pems.dot.ca.gov/feeds/D${d}/Data/5min/5minagg_latest.txt`, get)).text())),
  mn: get => [read("https://data.dot.state.mn.us/iris_xml/stat_sample.xml.gz", get).then(async r => globalThis.traffic.READ.MN(await new Response(r.body.pipeThrough(new DecompressionStream("gzip"))).text()))]
};
async function open(part, get = fetch) { const got = await Promise.allSettled(OPEN[part](get)); return { made: Date.now(), now: got.flatMap(g => g.status === "fulfilled" ? [g.value] : []), missing: got.flatMap((g, i) => g.status === "fulfilled" ? [] : [part === "ca" ? PEMS[i] : part]), none: got.every(g => g.status !== "fulfilled") } }
async function gather(env, get = fetch) {
  const now = {}, missing = []; await Promise.all(Object.entries(FEEDS).map(async ([id, [name, url, head]]) => { try { const key = env[name]?.trim(); if (!key) throw 0; const r = await get(url(encodeURIComponent(key)), { headers: { "User-Agent": "road-reports-collector", ...head?.(key) }, signal: AbortSignal.timeout(15000) }); if (!r.ok) throw 0; Object.assign(now, globalThis.traffic.READ[id](await r.json())) } catch { missing.push(id) } }));
  return { made: Date.now(), now, missing, none: missing.length === Object.keys(FEEDS).length };
}
export { gather, open, FEEDS };
export default {
  async fetch(request, env, context) {
    const from = request.headers.get("Origin"), page = PAGES.includes(from) ? from : null, answer = (status, body) => new Response(body, { status, headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": page ?? PAGES[0], "Cache-Control": status === 200 ? "public, max-age=60" : "no-store", "Vary": "Origin" } });
    if (request.method !== "GET") return answer(405, "{}"); if (from && !page) return answer(403, "{}");
    const part = new URL(request.url).pathname.slice(1); if (part && !Object.hasOwn(OPEN, part)) return answer(404, "{}");
    const store = caches.default, name = NOW + part; let had = await store.match(name); if (!had) { const { none, ...got } = part ? await open(part) : await gather(env); had = new Response(JSON.stringify(got), { headers: { "Content-Type": "application/json", "Cache-Control": `public, max-age=${none ? 30 : HOLD}` } }); context.waitUntil(store.put(name, had.clone())) }
    return answer(200, await had.text());
  }
};
