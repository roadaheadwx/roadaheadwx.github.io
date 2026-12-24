// How long snow stays on a road: it piles up as it falls, melts with warm air and sun, and traffic and plows wear it off. Inches of snow, °F, watts a square meter. No page parts here, so that Node can use it
"use strict";
(root => {
const DAYS = 3, SUN = 20 / 500, WHITE = 8 / 500, MELT = .027, PLOWED = 13, QUIET = 72, DRY = 4, DIFFUSE = .25, SHADE = .15;   // SUN: how much warmer than the air full light makes a bare road, WHITE: one under an inch of snow or more, which throws most of the light back. MELT: inches an hour for each degree above freezing. PLOWED, QUIET: hours in which two thirds are gone, from main roads and from small ones; DRY: the same for water
/** main: a road that is plowed; rest: what would lie there without plows; small: a road that is plowed late. deep: on the ground at the start */
const start = (deep = 0) => ({ main: 0, rest: 0, water: 0, small: Math.min(4, deep > 0 ? deep : 0) });
/** Some hours of weather. snow, rain (all water): inches in these hours. lit: the share of the direct sun that hills let through; some light always comes from the sky */
function after(s, { hours, temp, sun = 0, snow = 0, rain = 0, lit = 1 }) {
  const falls = snow + (temp <= 32 ? 5 * Math.max(0, rain - snow / 10) : 0), light = sun * (DIFFUSE + (1 - DIFFUSE) * lit), left = (v, slow) => Math.max(0, v + falls - hours * MELT * Math.max(0, temp + light * (v + falls >= 1 ? WHITE : SUN) - 32)) * Math.exp(-hours / slow);
  s.main = left(s.main, PLOWED); s.rest = left(s.rest, Infinity); s.small = left(s.small, QUIET); s.water = (s.water + (temp > 32 ? rain : 0)) * Math.exp(-hours / DRY); return s;
}
/** 0 neither, 1 wet, 2 snow or ice, NaN not known: [on main roads, on small ones]. rain3: water of the last 3 hours */
function lies(s, now, rain3) { if (now !== now) return [NaN, NaN]; const wet = rain3 >= .008 ? 1 : 0, main = s.main >= .06 && now <= 36 || s.rest >= 4 && now <= 34 || s.water >= .03 && now <= 32;   // the last: rain that freezes later
  return [main ? 2 : wet, main || s.small >= .5 && now <= 34 ? 2 : wet] }
root.melt = { DAYS, SHADE, start, after, lies };
})(globalThis);
