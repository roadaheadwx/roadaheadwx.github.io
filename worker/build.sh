#!/bin/bash
# Writes the one file that is the Worker "roadahead-traffic": worker/build.sh OUT. Only the readers of traffic.js go in, without comments
cd "$(dirname "$0")/.." && { sed -n '/^const put = /,/^function CA/p' traffic.js | grep -v '^function CA'; grep '^const FEWEST' traffic.js; sed -n '/^function OR/,/^}/p' traffic.js; grep '^function WA' traffic.js; echo 'globalThis.traffic = { READ: { CO, UT, OR, WA } };'; sed '1,/^\/\/ Its secrets/d' worker/traffic.js; } | sed -E 's# +// [^"`]*$##; s#^ +##' > "${1:?where to}"
