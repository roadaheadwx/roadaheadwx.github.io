#!/bin/bash
# Writes the one file that is uploaded as the Worker "roadahead-traffic": worker/build.sh OUT
cd "$(dirname "$0")/.." && { cat traffic.js; echo; cat worker/traffic.js; } > "${1:?where to}"
