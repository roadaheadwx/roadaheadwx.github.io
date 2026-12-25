// Cloudflare Worker "roadahead-traffic": the traffic of the states whose feeds want a key, read at most every two minutes and handed out as { made, now: { id: [value, time] }, missing }.
// Its secrets: KEY_COLORADO, KEY_UTAH, KEY_OREGON, KEY_WASHINGTON. A key is in no answer and in no message. The file to upload is made by worker/build.sh, which puts ../traffic.js, with the readers, before this
const PAGES = ["https://roadaheadwx.github.io", "https://appassets.androidplatform.net"], HOLD = 120, NOW = "https://traffic.invalid/now";
const FEEDS = { CO: ["KEY_COLORADO", k => `https://data.cotrip.org/api/v1/destinations?apiKey=${k}&limit=1000`], UT: ["KEY_UTAH", k => `https://www.udottraffic.utah.gov/api/v2/get/messagesigns?key=${k}&format=json`], OR: ["KEY_OREGON", k => `https://api.odot.state.or.us/tripcheck/TrafficDetector/Roadway?subscription-key=${k}`], WA: ["KEY_WASHINGTON", k => `https://wsdot.wa.gov/traffic/api/TravelTimes/TravelTimesREST.svc/GetTravelTimesAsJson?AccessCode=${k}`] };
async function gather(env, get = fetch) {
  const now = {}, missing = []; await Promise.all(Object.entries(FEEDS).map(async ([id, [name, url]]) => { try { const key = env[name]?.trim(); if (!key) throw 0; const r = await get(url(encodeURIComponent(key)), { headers: { "User-Agent": "road-reports-collector" }, signal: AbortSignal.timeout(15000) }); if (!r.ok) throw 0; Object.assign(now, globalThis.traffic.READ[id](await r.json())) } catch { missing.push(id) } }));
  return { made: Date.now(), now, missing };
}
export { gather, FEEDS };
export default {
  async fetch(request, env, context) {
    const from = request.headers.get("Origin"), page = PAGES.includes(from) ? from : null, answer = (status, body) => new Response(body, { status, headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": page ?? PAGES[0], "Cache-Control": status === 200 ? "public, max-age=60" : "no-store", "Vary": "Origin" } });
    if (request.method !== "GET") return answer(405, "{}"); if (from && !page) return answer(403, "{}");
    const store = caches.default; let had = await store.match(NOW); if (!had) { const got = await gather(env); had = new Response(JSON.stringify(got), { headers: { "Content-Type": "application/json", "Cache-Control": `public, max-age=${got.missing.length === Object.keys(FEEDS).length ? 30 : HOLD}` } }); context.waitUntil(store.put(NOW, had.clone())) }
    return answer(200, await had.text());
  }
};
