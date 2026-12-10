#!/bin/sh
set -eu

LIB="${LEMO_OPUSCAR_HOME:-D:/Orca/Ai-Studio/Ai-Studio}"
HERE=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
OUT="${OUT:-$HERE/../../build}"
native_path() {
  if command -v cygpath >/dev/null 2>&1; then cygpath -m "$1"; else printf '%s\n' "$1"; fi
}
LIB_WIN=$(native_path "$LIB")
HERE_WIN=$(native_path "$HERE")
OUT_WIN=$(native_path "$OUT")
PY="$LIB_WIN/.venv/Scripts/python.exe"
if [ ! -f "$PY" ]; then PY="$LIB_WIN/.venv/bin/python"; fi
mkdir -p "$OUT"
export LEMO_OPUSCAR_HOME="$LIB_WIN" PYTHONIOENCODING=utf-8
cd "$LIB"

"$PY" "$HERE_WIN/cues.py" "$OUT_WIN/cues.json"
"$PY" core/render/srt.py "$OUT_WIN/cues.json" "$OUT_WIN/subtitles_th.srt"
node core/render/readcheck.mjs "$HERE_WIN"
node core/render/video.mjs "$HERE_WIN" --fps 24 --workers 3 --out "$OUT_WIN/picture.mp4"
"$PY" "$HERE_WIN/mix.py" "$OUT_WIN/mix.wav"
sh core/render/mux.sh "$OUT_WIN/picture.mp4" "$OUT_WIN/mix.wav" "$OUT_WIN/test.mp4" 24 0
node core/render/still.mjs "$HERE_WIN" 4.5 --out "$OUT_WIN" --prefix poster_
cp "$OUT/poster_4.5.jpg" "$OUT/test.jpg"
printf '%s\n' "$OUT_WIN/test.mp4" "$OUT_WIN/test.jpg" "$OUT_WIN/subtitles_th.srt"
