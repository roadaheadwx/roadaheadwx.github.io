// The screen while the map loads: one of the reader's photos of roads, another each time. It holds nothing up: the page loads beneath it, and it goes as soon as the map is there, after 6 seconds, or at a touch
"use strict";
(root => {
const PHOTOS = 7, BRIGHT = [5, 7], MOST = 6000, KEY = "roadahead-photo", APP = root.RoadAheadApp; if (APP?.car?.() || location.hash) return;   // not on the car's screen, and not on the way to a commute or a sync code
let n = 0; try { n = (Math.abs(parseInt(localStorage.getItem(KEY))) || 0) % PHOTOS; localStorage.setItem(KEY, (n + 1) % PHOTOS) } catch {}
const file = k => `load-${k + 1}${!APP && innerWidth > innerHeight ? "w" : ""}.webp`, box = document.createElement("div"), photo = new Image(), bar = document.createElement("i"), name = document.createElement("b");
box.id = "loading"; box.setAttribute("aria-hidden", "true"); if (BRIGHT.includes(n + 1)) box.className = "bright"; name.textContent = "Road Ahead"; photo.alt = ""; photo.onload = () => photo.classList.add("in"); photo.src = file(n); box.append(photo, name, bar); document.body.append(box);
let over = false; const step = v => { bar.style.transform = `scaleX(${v})` };
function done() { if (over) return; over = true; clearTimeout(most); step(1); box.classList.add("out"); setTimeout(() => box.remove(), 400); if (!APP && !navigator.connection?.saveData) setTimeout(() => { new Image().src = file((n + 1) % PHOTOS) }, 5000) }   // the next one is then there at once
const most = setTimeout(done, MOST); box.onclick = done; requestAnimationFrame(() => step(.25)); document.addEventListener("DOMContentLoaded", () => step(.55));
root.loading = { step, done, get on() { return !over } };
})(globalThis);
