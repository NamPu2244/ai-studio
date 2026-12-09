#!/bin/sh
# Fetch a single style's upstream reference demo folder from lemomo-ai/lemo-opuscar
# into styles/<slug>/demo/ (and poster.jpg) without changing git remotes or branches.
# Usage: sh tools/fetch_demo.sh <slug>
set -e
cd "$(dirname "$0")/.."
SLUG="$1"
[ -n "$SLUG" ] && [ -f "styles/$SLUG/STYLE.md" ] || {
  echo "usage: sh tools/fetch_demo.sh <slug>   (see styles/README.md)"
  exit 1
}
TMP=$(mktemp -d "${TMPDIR:-/tmp}/lemo-demo.XXXXXX")
trap 'rm -rf "$TMP"' EXIT
echo "↓ fetching upstream demo for styles/$SLUG ..."
git clone --quiet --depth 1 --filter=blob:none --sparse --branch main \
  https://github.com/lemomo-ai/lemo-opuscar.git "$TMP"
(cd "$TMP" && git sparse-checkout set --no-cone "/styles/$SLUG/demo/" "/styles/$SLUG/poster.jpg")
if [ -d "$TMP/styles/$SLUG/demo" ]; then
  rm -rf "styles/$SLUG/demo"
  cp -R "$TMP/styles/$SLUG/demo" "styles/$SLUG/demo"
  echo "✓ styles/$SLUG/demo"
else
  echo "! upstream has no demo folder for $SLUG"
fi
if [ -f "$TMP/styles/$SLUG/poster.jpg" ]; then
  cp "$TMP/styles/$SLUG/poster.jpg" "styles/$SLUG/poster.jpg"
  echo "✓ styles/$SLUG/poster.jpg"
fi
