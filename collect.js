// Asks every source once and writes roads.json: node collect.js out.json [the last roads.json, a file or an address]
"use strict"; require("./roads.js"); const fs = require("fs"), [, , out, last] = process.argv, KEEP = 24 * 36e5;
async function ask(url, as) { for (let i = 0; ; i++) try { const r = await fetch(url, { signal: AbortSignal.timeout(40000), headers: { "User-Agent": "road-reports-collector" } }); if (!r.ok) throw Error(r.status); return { body: await r[as](), made: Date.parse(r.headers.get("last-modified")) || Date.now() } } catch (e) { if (i > 1) throw e; await new Promise(r => setTimeout(r, 1500 * (i + 1))) } }
/** One source: its reports by part. A part that fails keeps what it had, up to a day, and is named in missing */
async function source(id, before, now, get = ask) {
  const parts = {}, missing = [], old = [], was = before?.parts ?? {};
  await Promise.all(roads.SOURCES[id].parts().map(async ([name, url, as, read, next]) => { try { let { body, made } = await get(url, as), n = 0; const list = read(body, made, now); while (next && (url = next(body, ++n))) { ({ body } = await get(url, as)); list.push(...read(body, made, now)) } parts[name] = { made: Math.min(made, now), list } } catch (e) { if (was[name] && now - was[name].made < KEEP) { parts[name] = was[name]; old.push(name) } else missing.push(name) } }));
  return { missing, old, parts };
}
async function all(before, now = Date.now(), get) { const ids = Object.keys(roads.SOURCES), got = await Promise.all(ids.map(id => source(id, before?.sources?.[id], now, get))); return { made: now, sources: Object.fromEntries(ids.map((id, i) => [id, got[i]])) } }
module.exports = { source, all };
if (require.main === module) (async () => {
  let before = null; if (last) try { before = /^https:/.test(last) ? await (await fetch(last)).json() : JSON.parse(fs.readFileSync(last, "utf8")) } catch { console.log("no earlier file") }
  const got = await all(before); if (!Object.values(got.sources).some(s => Object.keys(s.parts).length)) { console.error("nothing could be read"); process.exit(1) } fs.writeFileSync(out, JSON.stringify(got));
  for (const [id, s] of Object.entries(got.sources)) { const by = {}; for (const r of Object.values(s.parts).flatMap(p => p.list)) by[`${r.kind} ${r.level}`] = (by[`${r.kind} ${r.level}`] ?? 0) + 1; console.log(id, JSON.stringify(by), s.missing.length ? "missing: " + s.missing : "", s.old.length ? "kept: " + s.old : "") }
})();
