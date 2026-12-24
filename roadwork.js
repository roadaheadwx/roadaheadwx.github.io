// Finds routes in the routing files of downloaded regions, beside the page so that the page does not stand still meanwhile
"use strict";
importScripts("units.js", "drive.js", "nav.js", "roadnet.js");
let net = null, of = "", work = Promise.resolve();
async function load(ids) {
  const key = ids.join(); if (of === key) return net; net = null; of = "";   // the old one goes first: two may be too much for a phone
  const list = []; for (const id of ids) { const r = await fetch(`area/roads/${id}`); if (!r.ok) throw Error("The roads of a region could not be read."); list.push(roadnet.open(new Uint8Array(await new Response(r.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer()))) }
  net = roadnet.join(list); of = key; return net;
}
onmessage = e => { const { id, ids, question, metric } = e.data; work = work.then(async () => { try { units.set.km = !!metric; postMessage({ id, answer: roadnet.answer(await load(ids), question) }) } catch (x) { postMessage({ id, error: x.message, code: x.code }) } }) };
