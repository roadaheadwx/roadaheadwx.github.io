// The app opens check.html in the background every few hours: looks at the commutes, tells what is hard, and says when it is done
"use strict";
(async () => {
  const APP = window.RoadAheadApp; try {
    const kept = JSON.parse(localStorage.getItem("roadahead") ?? "{}"); for (const k in units.set) units.set[k] = !!kept[k];
    const reports = async () => { const r = await fetch("get/https://roadaheadwx.github.io/roads.json", { signal: AbortSignal.timeout(60000) }); if (!r.ok) throw Error(r.status); return Object.entries((await r.json()).sources).filter(([id]) => roads.SOURCES[id]).flatMap(([, s]) => Object.values(s.parts).flatMap(p => p.list)).filter(q => q.p || q.l) };
    await commute.check((id, title, text) => APP.commute(id, title, text), reports);
  } finally { APP?.checked() }
})();
