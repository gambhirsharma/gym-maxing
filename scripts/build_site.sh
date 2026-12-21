#!/usr/bin/env bash
# Assembles the GitHub Pages landing site into _site/.
# docs/ holds the page itself; brand assets and the 3D model are copied from public/
# so there's a single source of truth for them.
set -euo pipefail
cd "$(dirname "$0")/.."
OUT="${1:-_site}"
rm -rf "$OUT"
mkdir -p "$OUT/assets"
cp -r docs/. "$OUT/"
cp -r public/brand public/model "$OUT/assets/"
cp public/logo.svg public/favicon.ico public/apple-touch-icon.png "$OUT/assets/"
touch "$OUT/.nojekyll"
echo "Site built in $OUT/"
