#!/bin/sh
# Download free OFL Thai fonts (Noto Sans Thai, IBM Plex Sans Thai, Prompt) into core/fonts/
# so films can render crisp Thai typography completely offline via @font-face (/core/fonts/...).
set -e
cd "$(dirname "$0")/.."
mkdir -p core/fonts

fetch_font() {
  name="$1"
  url="$2"
  dest="core/fonts/$name"
  if [ -s "$dest" ]; then
    echo "✓ $dest (already present)"
    return 0
  fi
  echo "↓ $name"
  curl -fsSL --retry 3 --retry-delay 2 "$url" -o "$dest.tmp"
  mv "$dest.tmp" "$dest"
  echo "✓ $dest"
}

fetch_font "NotoSansThai-Regular.ttf" \
  "https://github.com/google/fonts/raw/main/ofl/notosansthai/NotoSansThai%5Bwdth%2Cwght%5D.ttf"
fetch_font "IBMPlexSansThai-Regular.ttf" \
  "https://github.com/google/fonts/raw/main/ofl/ibmplexsansthai/IBMPlexSansThai-Regular.ttf"
fetch_font "IBMPlexSansThai-Bold.ttf" \
  "https://github.com/google/fonts/raw/main/ofl/ibmplexsansthai/IBMPlexSansThai-Bold.ttf"
fetch_font "Prompt-Regular.ttf" \
  "https://github.com/google/fonts/raw/main/ofl/prompt/Prompt-Regular.ttf"
fetch_font "Prompt-Bold.ttf" \
  "https://github.com/google/fonts/raw/main/ofl/prompt/Prompt-Bold.ttf"
fetch_font "NotoSerifThai-Regular.ttf" \
  "https://github.com/google/fonts/raw/main/ofl/notoserifthai/NotoSerifThai%5Bwdth%2Cwght%5D.ttf"
fetch_font "Charm-Regular.ttf" \
  "https://github.com/google/fonts/raw/main/ofl/charm/Charm-Regular.ttf"
fetch_font "Charm-Bold.ttf" \
  "https://github.com/google/fonts/raw/main/ofl/charm/Charm-Bold.ttf"
fetch_font "Sriracha-Regular.ttf" \
  "https://github.com/google/fonts/raw/main/ofl/sriracha/Sriracha-Regular.ttf"
fetch_font "Kanit-Bold.ttf" \
  "https://github.com/google/fonts/raw/main/ofl/kanit/Kanit-Bold.ttf"
fetch_font "ChakraPetch-Bold.ttf" \
  "https://github.com/google/fonts/raw/main/ofl/chakrapetch/ChakraPetch-Bold.ttf"

echo "Done: Thai OFL fonts ready in core/fonts/"
