#!/bin/sh
# Cache missing style posters (styles/<slug>/poster.jpg) locally so Lemo Studio's Style Gallery works 100% offline.
set -e
cd "$(dirname "$0")/.."
BASE="https://raw.githubusercontent.com/lemomo-ai/lemo-opuscar/439b98af08b04400f8fd8a8dd19cd773c0c96532/styles"

missing=0
fetched=0
for dir in styles/*/; do
  slug=$(basename "$dir")
  case "$slug" in _*) continue ;; esac
  [ -f "${dir}style.json" ] || continue
  [ -s "${dir}poster.jpg" ] && continue
  missing=$((missing + 1))
  if curl -fsSL --retry 2 --max-time 15 "$BASE/$slug/poster.jpg" -o "${dir}poster.jpg.tmp"; then
    mv "${dir}poster.jpg.tmp" "${dir}poster.jpg"
    fetched=$((fetched + 1))
  else
    rm -f "${dir}poster.jpg.tmp"
    echo "! skipped $slug"
  fi
done
echo "Done: fetched $fetched / $missing missing posters."
