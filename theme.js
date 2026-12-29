// Light or dark: always one of them, or by day and night where the reader is. On the car's screen the map goes with the car, unless told otherwise. Loaded before the page is drawn
"use strict";
(root => {
const RAD = Math.PI / 180;
/** How high the sun stands, in degrees */
function height(lon, lat, t) {
  const d = t / 864e5 - 10957.5, g = (357.529 + .98560028 * d) * RAD, q = 280.459 + .98564736 * d, l = (q + 1.915 * Math.sin(g) + .02 * Math.sin(2 * g)) * RAD, e = 23.439 * RAD, up = Math.asin(Math.sin(e) * Math.sin(l)), across = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l)), hour = ((18.697374558 + 24.06570982441908 * d) * 15 + lon) * RAD - across;
  return Math.asin(Math.sin(lat * RAD) * Math.sin(up) + Math.cos(lat * RAD) * Math.cos(up) * Math.cos(hour)) / RAD;
}
/** From sunrise to sunset: the upper edge of the sun, as the air bends its light */
const day = (at, t) => height(at[0], at[1], t) > -.833;
/** Without a known place: the middle of the time zone, without summer time, at the latitude of the northern states */
const zone = year => [-Math.max(new Date(year, 0, 1).getTimezoneOffset(), new Date(year, 6, 1).getTimezoneOffset()) / 4, 42];
/** v: { look, car, at }; car: null on the phone, or whether the car shows its night colors */
const isDark = (v, car, t) => { const w = car === null ? v.look : v.car; return w === "light" ? false : w === "dark" ? true : car !== null ? car : !day(v.at ?? zone(new Date(t).getFullYear()), t) };
root.theme = { height, day, zone, isDark };

if (typeof document === "undefined") return;
const KEY = "roadahead-look", APP = root.RoadAheadApp, CAR = !!APP?.car?.(), read = () => { try { return { look: "auto", car: "car", at: null, ...JSON.parse(localStorage.getItem(KEY)) } } catch { return { look: "auto", car: "car", at: null } } }, html = document.documentElement, dark = new EventTarget(); dark.matches = null;
function update() {
  const is = isDark(read(), CAR ? APP.night?.() ?? true : null, Date.now()); if (is === dark.matches) return; dark.matches = is; html.classList.toggle("dark", is); html.style.colorScheme = is ? "dark" : "light"; dark.dispatchEvent(new Event("change"));
}
const change = more => { try { localStorage.setItem(KEY, JSON.stringify({ ...read(), ...more })) } catch {} update() };
/** Where the reader is, to a tenth of a degree: enough for the sun */
const here = (lon, lat) => { const at = [lon, lat].map(v => Math.round(v * 10) / 10), was = read().at; if (!was || was[0] !== at[0] || was[1] !== at[1]) change({ at }) };
Object.assign(root.theme, { dark, read, change, here, update }); update(); html.classList.toggle("car", CAR);   // from the start: on the car's screen the page's own buttons would lie under those of the car until car.js has loaded
setInterval(update, 3e4); document.addEventListener("visibilitychange", () => { if (!document.hidden) update() }); addEventListener("storage", e => { if (e.key === KEY) update() });
if (!CAR) navigator.permissions?.query({ name: "geolocation" }).then(p => { if (p.state === "granted") navigator.geolocation.getCurrentPosition(p => here(p.coords.longitude, p.coords.latitude), () => {}, { maximumAge: 6 * 36e5, timeout: 2e4 }) }).catch(() => {});   // only if it may be known without asking
})(typeof window === "undefined" ? globalThis : window);
