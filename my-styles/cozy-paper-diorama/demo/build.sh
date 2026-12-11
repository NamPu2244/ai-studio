#!/bin/sh
set -eu
DEMO=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
LIB=${LEMO_OPUSCAR_HOME:-$(git -C "$DEMO" rev-parse --show-toplevel)}
OUT=${OUT:-"$LIB/films/cozy-paper-diorama-stills"}
mkdir -p "$OUT"
OUT=$(CDPATH= cd -- "$OUT" && pwd)
cd "$LIB"
export LEMO_STUDIO_RENDER=1
frame() {
  node core/render/still.mjs "$DEMO" 0.25 --q "$1&edition=reference" --size 1600x900 --out "$OUT" --prefix "$2-"
  mv "$OUT/$2-0.25.jpg" "$OUT/$2.jpg"
}
frame 'scene=market' '01-morning-market'
frame 'scene=bridge' '02-bridge-after-rain'
frame 'scene=tea' '03-snowy-teahouse'
frame 'scene=bridge&weather=rain' '01-paper-rain'
frame 'scene=bridge&weather=breeze' '02-light-breeze'
frame 'scene=bridge&weather=gust' '03-strong-wind'
frame 'scene=bridge&weather=leaves' '04-falling-leaves'
