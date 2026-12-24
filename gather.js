// Collects the reports of every source (see roads.js). Used by collect.js, and by the app for Android, which asks the sources itself
"use strict";
(root => {
const KEEP = 24 * 36e5;
/** One source: its reports by part. get(address, "json" or "text") gives { body, made }. A part that fails keeps what it had, up to a day, and is named in missing */
async function source(id, before, now, get) {
  const parts = {}, missing = [], old = [], was = before?.parts ?? {};
  await Promise.all(root.roads.SOURCES[id].parts().map(async ([name, url, as, read, next]) => { try { let { body, made } = await get(url, as), n = 0; const list = read(body, made, now); while (next && (url = next(body, ++n))) { ({ body } = await get(url, as)); list.push(...read(body, made, now)) } parts[name] = { made: Math.min(made, now), list } } catch (e) { if (was[name] && now - was[name].made < KEEP) { parts[name] = was[name]; old.push(name) } else missing.push(name) } }));
  return { asked: now, missing, old, parts };
}
/** only: the sources to ask; the others stay as they were */
async function all(before, now, get, only = Object.keys(root.roads.SOURCES)) { const ids = Object.keys(root.roads.SOURCES), got = await Promise.all(ids.map(id => only.includes(id) ? source(id, before?.sources?.[id], now, get) : before?.sources?.[id])); return { made: now, sources: Object.fromEntries(ids.map((id, i) => [id, got[i]]).filter(q => q[1])) } }
root.gather = { source, all };
})(globalThis);
