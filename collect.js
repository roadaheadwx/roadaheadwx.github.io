// Asks every source once and writes roads.json: node collect.js out.json [the last roads.json, a file or an address]
"use strict"; require("./roads.js"); require("./gather.js"); const fs = require("fs"), [, , out, last] = process.argv;
async function ask(url, as) { for (let i = 0; ; i++) try { const r = await fetch(url, { signal: AbortSignal.timeout(40000), headers: { "User-Agent": "road-reports-collector" } }); if (!r.ok) throw Error(r.status); return { body: await r[as](), made: Date.parse(r.headers.get("last-modified")) || Date.now() } } catch (e) { if (i > 1) throw e; await new Promise(r => setTimeout(r, 1500 * (i + 1))) } }
(async () => {
  let before = null; if (last) try { before = /^https:/.test(last) ? await (await fetch(last)).json() : JSON.parse(fs.readFileSync(last, "utf8")) } catch { console.log("no earlier file") }
  const got = await gather.all(before, Date.now(), ask); if (!Object.values(got.sources).some(s => Object.keys(s.parts).length)) { console.error("nothing could be read"); process.exit(1) } fs.writeFileSync(out, JSON.stringify(got));
  for (const [id, s] of Object.entries(got.sources)) { const by = {}; for (const r of Object.values(s.parts).flatMap(p => p.list)) by[`${r.kind} ${r.level}`] = (by[`${r.kind} ${r.level}`] ?? 0) + 1; console.log(id, JSON.stringify(by), s.missing.length ? "missing: " + s.missing : "", s.old.length ? "kept: " + s.old : "") }
})();
