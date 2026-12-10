#!/bin/bash
# Builds the website's demo: bundles the plugin's own drawing code into docs/room.js, a plain script the page loads.
# GitHub Pages serves docs/. Run after a change to the room or the terminal rows.
set -e
cd "$(dirname "$0")"
bun build room-entry.ts --outfile .room.mjs --format esm --minify --target browser
{ echo '(()=>{'; cat .room.mjs; echo '})();'; } > ../docs/room.js
rm .room.mjs
