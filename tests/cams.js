"use strict"; const assert = require("assert"); require("../cams.js"); const { packed, looks } = require("../camsmake.js");
assert.equal(looks("Northbound"), "Looking north"); assert.equal(looks("SE"), "Looking southeast"); assert.equal(looks("Unknown"), ""); assert.equal(looks(""), "");
const url = n => `http://TripCheck.com/roadcams/cams/${n}.jpg `, p = packed([["-121.5", "44.5", "Pass", [["Looking north", url("a")]]], [-121.5001, 44.5, "Pass", [["Looking south", url("b")], ["", url("a")]]], [-121.4, 44.5, "", [["", url("c")]]], [-120, 44, "Elsewhere", [["", "https://lodge.example/x.jpg"]]], [0, 0, "Nowhere", [["", url("d")]]], [-121, 44, "Off", []]]);
assert.equal(p.base, "https://www.tripcheck.com/roadcams/cams/"); assert.deepEqual(p.list, [[-121.5, 44.5, "Pass", [["Looking north", "a.jpg"], ["Looking south", "b.jpg"]]], [-121.4, 44.5, "Camera", [["", "c.jpg"]]]]);
const list = cams.read({ sources: { OR: p } }); assert.equal(list[0].views[1].url, "https://www.tripcheck.com/roadcams/cams/b.jpg"); assert.equal(list[0].src, "OR");
const r = { shape: [[-121.6, 44.5], [-121.3, 44.5]], cum: [0, 23800] }, by = cams.along(r, [{ lon: -121.4, lat: 44.501 }, { lon: -121.5, lat: 44.4995 }, { lon: -121.45, lat: 44.51 }]);
assert.equal(by.length, 2); assert.ok(by[0].lon === -121.5 && Math.abs(by[0].d - 7933) < 20 && Math.abs(by[0].off - 56) < 3);
assert.equal(cams.fresh("https://a/b.jpg", 6e4 * 5), "https://a/b.jpg?t=5"); assert.equal(cams.fresh("https://a/b?x=1", 0), "https://a/b?x=1&t=0");
// The page may show a picture only from the hosts it names
const fs = require("fs"), page = fs.readFileSync(__dirname + "/../index.html", "utf8"), hosts = /HOSTS = new Set\("([^"]+)"/.exec(fs.readFileSync(__dirname + "/../camsmake.js", "utf8"))[1].split(" "), img = /img-src ([^;]+)/.exec(page)[1]; for (const h of hosts) assert.ok(img.includes("https://" + h), h);
console.log("ok, the cameras");
