// The units the reader chose, as in Snow Stake and High Route. Everything is worked out in meters, °F, mph and inches; only what is shown or said goes through here
"use strict";
(root => {
const set = { metric: false, km: false, meters: false, cm: false }, MILE = 1609.344, one = v => v < 10 ? v.toFixed(1) : String(Math.round(v));
root.units = { set,
  temp: f => Math.round(set.metric ? (f - 32) / 1.8 : f), get degree() { return set.metric ? "°C" : "°F" }, get freezing() { return set.metric ? 0 : 32 },
  wind: v => Math.round(set.metric ? v * 1.609344 : v), get blow() { return set.metric ? "km/h" : "mph" },
  far: m => one(m / (set.km ? 1000 : MILE)), get mi() { return set.km ? "km" : "mi" }, get mile() { return set.km ? "Km" : "Mile" }, get miles() { return set.km ? "Km" : "Miles" },
  pace: v => Math.round(v * (set.km ? 3.6 : 2.23694)), limit: mph => Math.round(set.km ? mph * 1.609344 : mph), get speed() { return set.km ? "km/h" : "mph" },
  high: m => set.meters ? m : m * 3.28084, get height() { return set.meters ? "meters" : "feet" },
  snow: inch => { const v = inch * (set.cm ? 2.54 : 1); return `${v < .1 ? "under 0.1" : v.toFixed(1)} ${set.cm ? "cm/h" : "in/h"}` }, rain: inch => set.cm ? `${inch * 25.4 < .1 ? "under 0.1" : (inch * 25.4).toFixed(1)} mm/h` : `${inch < .01 ? "under 0.01" : inch.toFixed(2)} in/h`, deep: inch => inch * (set.cm ? 2.54 : 1), get inches() { return set.cm ? "cm" : "inches" } };
})(globalThis);
