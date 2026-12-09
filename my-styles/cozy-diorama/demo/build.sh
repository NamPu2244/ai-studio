#!/bin/sh
set -eu
LIB="${LIB:-/Users/nampu/MyProject/VDO/lemo-opuscar-standalone}"
OUT="${OUT:-/tmp/cozy-diorama-demo-out}"
mkdir -p "$OUT"
node "$LIB/core/render/still.mjs" "$(cd "$(dirname "$0")" && pwd)" 0 1 --size 1920x1080 --out "$OUT"
echo "Rendered style frames into $OUT"
