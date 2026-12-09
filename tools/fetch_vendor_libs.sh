#!/bin/sh
# Download offline Creative Coding vendor libraries (Rough.js, GSAP, p5.brush) into core/vendor/
# so generated HTML films can import /core/vendor/*.js completely offline under LEMO_STUDIO_RENDER=1.
set -e
cd "$(dirname "$0")/.."
mkdir -p core/vendor

fetch_lib() {
  name="$1"
  url="$2"
  dest="core/vendor/$name"
  if [ -s "$dest" ]; then
    echo "✓ $dest (already present)"
    return 0
  fi
  echo "↓ $name"
  curl -fsSL --retry 3 --retry-delay 2 "$url" -o "$dest.tmp"
  mv "$dest.tmp" "$dest"
  echo "✓ $dest"
}

fetch_lib "rough.esm.js" \
  "https://cdn.jsdelivr.net/npm/roughjs@4.6.6/bundled/rough.esm.js"
fetch_lib "gsap.min.js" \
  "https://cdn.jsdelivr.net/npm/gsap@3.12.7/dist/gsap.min.js"
fetch_lib "p5.min.js" \
  "https://cdn.jsdelivr.net/npm/p5@1.11.3/lib/p5.min.js"
fetch_lib "p5.brush.min.js" \
  "https://cdn.jsdelivr.net/npm/p5.brush@1.1.4/dist/p5.brush.min.js"

echo "Done: vendor libraries ready in core/vendor/"
