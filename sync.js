// Keeps the saved drives, and apart from them the saved places, the same on every device that has the same code. Each drive is packed and encrypted with the code before it is sent.
// Works in the page and in Node. worker/sync.js is the other end.
// kind: "" for the drives, "places" for the rest, which versions before 0.69 do not know: it has a place of its own under the same code. fits(route): whether what came is one; copies: an edit on two devices keeps both
// read(): the routes here, or null when they were lost: that deletes none elsewhere; apply({ put: [routes], drop: [ids] }): changes them at once; later(route): not ready to be sent yet; plain(route): its content as text
globalThis.createDriveSync = ({ url, storage, read, apply, report, later = () => false, plain = r => JSON.stringify({ ...r, edited: undefined }), send = (...a) => fetch(...a), kind = "", fits = r => Array.isArray(r.places), copies = true }) => {
  const LETTERS = "0123456789ABCDEFGHJKMNPQRSTVWXYZ", CODE = "roadahead-sync", KINDS = ["", "places"], baseOf = k => "roadahead-sync-base" + (k && "-" + k), BASE = baseOf(kind), encode = new TextEncoder();
  const bytes = async text => new Uint8Array(await crypto.subtle.digest("SHA-256", encode.encode(text))), hex = async text => [...await bytes(text)].map(b => b.toString(16).padStart(2, "0")).join("");
  let busy = null, again = false;

  const tidy = text => {   // the code as typed, or null when it cannot be one
    const t = String(text).toUpperCase().replace(/[\s-]/g, "").replace(/O/g, "0").replace(/[IL]/g, "1");
    return t.length === 26 && [...t].every(c => LETTERS.includes(c)) ? t : null;
  };
  const code = () => tidy(storage.getItem(CODE) || ""), show = c => c.match(/.{1,5}/g).join("-");
  const random = () => [...crypto.getRandomValues(new Uint8Array(26))].map(b => LETTERS[b & 31]).join("");
  // What each route was when it was last the same here and there: { id: { v: version there, sum: of its content, null when deleted } }
  const base = () => { try { return JSON.parse(storage.getItem(BASE)) ?? {} } catch { return {} } }, remember = b => storage.setItem(BASE, JSON.stringify(b));
  function sum(route) { if (!route) return null; let a = 0xdeadbeef, b = 0x41c6ce57; for (const ch of encode.encode(plain(route))) { a = Math.imul(a ^ ch, 2654435761); b = Math.imul(b ^ ch, 1597334677) } return (a >>> 0).toString(36) + "." + (b >>> 0).toString(36) }

  const idOf = (c, k) => hex(`road ahead ${k && k + " "}code ${c}`);
  const keys = async c => ({ id: await idOf(c, kind), key: await crypto.subtle.importKey("raw", await bytes("road ahead key " + c), "AES-GCM", false, ["encrypt", "decrypt"]), item: id => hex(`road ahead ${c} ${kind || "drive"} ${id}`) });
  const through = async (data, stream) => new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(stream)).arrayBuffer());
  async function lock(key, value) {
    const iv = crypto.getRandomValues(new Uint8Array(12)), sealed = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, await through(encode.encode(JSON.stringify(value)), new CompressionStream("gzip"))));
    let out = ""; for (const part of [iv, sealed]) for (let i = 0; i < part.length; i += 8192) out += String.fromCharCode(...part.subarray(i, i + 8192)); return btoa(out);
  }
  async function unlock(key, data) {
    const all = Uint8Array.from(atob(data), c => c.charCodeAt(0)), got = JSON.parse(new TextDecoder().decode(await through(await crypto.subtle.decrypt({ name: "AES-GCM", iv: all.slice(0, 12) }, key, all.slice(12)), new DecompressionStream("gzip"))));
    if (typeof got?.id !== "string" || got.route && (got.route.id !== got.id || !fits(got.route))) throw Error("not a drive");
    return got;
  }
  async function call(method, id, item, version, body) {
    const r = await send(url, { method, cache: "no-store", headers: { "X-Code": id, ...(item && { "X-Item": item }), ...(body && { "X-Version": String(version), "Content-Type": "text/plain" }) }, body });
    if (![200, 204, 404, 409, 413].includes(r.status)) throw Object.assign(Error("sync " + r.status), { status: r.status });
    return { status: r.status, body: r.status === 200 ? await r.json() : null };
  }
  async function each(list, work) { const left = [...list]; await Promise.all(Array.from({ length: 4 }, async () => { while (left.length) await work(left.shift()) })) }
  const newId = () => [...crypto.getRandomValues(new Uint8Array(8))].map(b => (b % 36).toString(36)).join("");

  // take: the routes there replace those here
  async function round(c, take) {
    const k = await keys(c); let large = [];
    for (let go = 0; go < 6; go++) {
      let index = await call("GET", k.id); if (code() !== c) return;
      if (index.status === 404 && kind) {   // the first time. Not again once it was there: then the whole code is being deleted
        if (Object.keys(base()).length) throw Error("no " + kind); if ((await call("PUT", k.id)).status !== 200) throw Error("no code"); take = false; index = { body: [] }; if (code() !== c) return;
      }
      if (index.status === 404) { await wipe(c, KINDS.slice(1)).catch(() => {}); if (code() === c) forget(); report("gone"); return }
      const there = new Map(index.body.map(([item, v]) => [item, v])), known = new Map(), was = base();
      for (const id of new Set([...(read() ?? []).map(r => r.id), ...Object.keys(was)])) known.set(await k.item(id), id);
      const got = new Map(); await each([...there].filter(([item, v]) => was[known.get(item)]?.v !== v), async ([item, v]) => { const r = await call("GET", k.id, item); if (r.body) { const p = await unlock(k.key, r.body.data); got.set(p.id, { ...p, v: r.body.version }) } });
      if (code() !== c) return;
      // Nothing may wait between here and apply
      const mineNow = read(), here = new Map((mineNow ?? []).map(r => [r.id, r])), next = mineNow ? base() : {}, put = [], drop = [], up = [];
      for (const id of new Set([...here.keys(), ...Object.keys(next), ...got.keys()])) {
        const mine = here.get(id), old = next[id], theirs = got.get(id), now = sum(mine), changed = !take && (old ? now !== old.sum : !!mine); if (mine && !take && later(mine)) continue;
        if (!theirs) { if (take && mine && !old) drop.push(id); else if (changed) up.push({ id, route: mine ?? null, v: old?.v ?? 0 }); continue }
        const sent = sum(theirs.route), accept = () => { if (sent !== now) theirs.route ? put.push(theirs.route) : mine && drop.push(id); next[id] = { v: theirs.v, sum: sent } };
        if (!changed || sent === now) accept();
        else if (!theirs.route) up.push({ id, route: mine, v: theirs.v });   // deleted there but edited here: it stays
        else if (!mine) accept();   // deleted here but edited there: it comes back
        else if (!copies) (mine.edited ?? 0) > (theirs.route.edited ?? 0) ? up.push({ id, route: mine, v: theirs.v }) : accept();   // the newer one
        else {   // edited on both: the newer one keeps its place, the other becomes a copy
          const newer = (mine.edited ?? 0) >= (theirs.route.edited ?? 0), copy = r => ({ ...r, id: newId(), name: `${(r.name || "Drive").slice(0, 60)} (other device)` }), extra = copy(newer ? theirs.route : mine);
          if (newer) up.push({ id, route: mine, v: theirs.v }); else accept();
          put.push(extra); up.push({ id: extra.id, route: extra, v: 0 });
        }
      }
      if (put.length || drop.length) apply({ put, drop }); remember(next); take = false;
      let clash = false; large = [];
      await each(up, async ({ id, route, v }) => {
        const r = await call("PUT", k.id, await k.item(id), v, await lock(k.key, { id, route: route && { ...JSON.parse(plain(route)), edited: route.edited } })); if (code() !== c) return;
        if (r.status === 200) { const b = base(); b[id] = { v: r.body.version, sum: sum(route) }; remember(b) } else if (r.status === 413) large.push(route?.name || "Drive without a name"); else clash = true;
      });
      if (code() !== c) return;
      if (!clash) { report(large.length ? "large" : "done", large); return }
    }
    throw Error("sync kept changing");
  }
  function sync(take) {
    const c = code(); if (!c) return Promise.resolve();
    if (busy) { if (take === true) return busy.then(() => sync(true)); again = true; return busy }
    report("busy"); busy = round(c, take === true).catch(e => report("failed", e)).finally(() => { busy = null; if (again) { again = false; return sync() } });
    return busy;
  }
  const fresh = () => { for (const k of KINDS) storage.removeItem(baseOf(k)) }, wipe = async (c, kinds) => { for (const k of kinds) await call("DELETE", await idOf(c, k)) };
  function forget() { storage.removeItem(CODE); fresh() }
  const peek = async text => { const c = tidy(text); return c ? (await call("GET", (await keys(c)).id)).body : null };   // what is under this code, or null when there is none

  return {
    code: () => code() && show(code()), tidy, sync, stop: forget, peek,
    async create() { if (busy) await busy; const c = random(); if ((await call("PUT", (await keys(c)).id)).status !== 200) throw Error("no code"); fresh(); storage.setItem(CODE, c); await sync() },
    // Adds the routes here to those with this code, or with `replace` takes those as they are. False when there are none
    async join(text, replace) { const c = tidy(text); if (!c || !await peek(c)) return false; if (busy) await busy; if (code() === c) { await sync(); return true } fresh(); storage.setItem(CODE, c); await sync(!!replace); return true },
    async erase() { if (busy) await busy; const c = code(); if (c) { await wipe(c, KINDS); forget() } }
  };
};

// The saved places and the colors of the folders, as what is kept in "roadahead-places" and as the single things that are sent
createDriveSync.places = {
  fits: r => /^#[0-9a-f]{6}$/.test(r.color) && typeof r.folder === "string" || typeof r.name === "string" && Number.isFinite(r.lon) && Number.isFinite(r.lat),
  pack: v => [...v.places.filter(p => p.id).map(p => ({ id: p.id, name: p.name, more: p.more ?? "", lon: p.lon, lat: p.lat, folder: p.folder ?? "", edited: p.at ?? 0 })), ...Object.entries(v.colors ?? {}).map(([folder, color]) => ({ id: "color " + folder, folder, color, edited: v.dyed?.[folder] ?? 0 }))],
  /** Changes v. The same place saved on two devices becomes one, on each device the same one; true when that happened */
  apply(v, { put, drop }) {
    const gone = new Set(drop), by = new Map(v.places.map(p => [p.id, p])), colors = { ...v.colors }, dyed = { ...v.dyed }; let one = false;
    for (const f of Object.keys(colors)) if (gone.has("color " + f)) { delete colors[f]; delete dyed[f] } for (const id of gone) by.delete(id);
    for (const { edited, ...r } of put) if (r.color) { colors[r.folder] = r.color; dyed[r.folder] = edited } else by.set(r.id, { ...r, at: edited });
    for (const { id } of put) for (const o of [...by.values()]) {
      const p = by.get(id); if (!p) break; if (o.id === id || o.name !== p.name || Math.abs(o.lat - p.lat) > .0015 || Math.abs(o.lon - p.lon) > .002) continue;
      const [stay, go] = o.id < id ? [o, p] : [p, o]; by.delete(go.id); if (!stay.folder && go.folder) by.set(stay.id, { ...stay, folder: go.folder }); one = true;
    }
    v.places = [...by.values()].sort((a, b) => a.name.localeCompare(b.name) || (a.id < b.id ? -1 : 1)); v.colors = colors; v.dyed = dyed; return one;
  }
};
