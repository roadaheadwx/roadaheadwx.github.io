// Day and night: sunrise and sunset as the tables of the U.S. Naval Observatory give them, to about two minutes, and what the settings choose
"use strict"; require("../theme.js"); const assert = require("assert"), T = theme, at = s => Date.parse(s), M = 6e4;
const turns = (place, t, toDay) => { assert.equal(T.day(place, t - 3 * M), !toDay); assert.equal(T.day(place, t + 3 * M), toDay) };
turns([-104.98, 39.74], at("2026-12-21T14:17:00Z"), true); turns([-104.98, 39.74], at("2026-12-21T23:38:00Z"), false);   // Denver, 7:17 AM and 4:38 PM
turns([-122.33, 47.61], at("2026-06-21T12:11:00Z"), true); turns([-122.33, 47.61], at("2026-06-22T04:11:00Z"), false);   // Seattle, 5:11 AM and 9:11 PM
assert.equal(T.day([-149.9, 71.3], at("2026-12-21T22:00:00Z")), false); assert.equal(T.day([-149.9, 71.3], at("2026-06-21T10:00:00Z")), true);   // north of the Arctic Circle
const noon = at("2026-12-26T19:00:00Z"), night = at("2026-12-26T07:00:00Z"), v = { look: "auto", car: "car", at: [-105, 40] };
assert.deepEqual([T.isDark(v, null, noon), T.isDark(v, null, night)], [false, true]); assert.deepEqual([T.isDark({ ...v, look: "light" }, null, night), T.isDark({ ...v, look: "dark" }, null, noon)], [false, true]);
assert.deepEqual([T.isDark(v, true, noon), T.isDark(v, false, night)], [true, false]); assert.deepEqual([T.isDark({ ...v, car: "light" }, true, night), T.isDark({ ...v, car: "dark", look: "light" }, false, noon)], [false, true]);   // the car's setting is its own
const z = T.zone(2026); assert(Math.abs(z[0]) <= 210 && z[1] === 42); console.log("theme ok");
