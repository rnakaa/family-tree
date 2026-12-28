#!/bin/sh
# ディープラインを Web に書き出して、ひろば（apps/web）から配れる所に置く。
#   sh games/deep-line/export-web.sh
# 置き場所：apps/web/public/games/deep-line/（git には入れない）。ひろばの潜水艇の部屋が、ここを開く。
set -eu
cd "$(dirname "$0")"
OUT="../../apps/web/public/games/deep-line"
GODOT="${GODOT:-godot}"
mkdir -p "$OUT"
"$GODOT" --headless --path . --export-release "Web" "$OUT/index.html"
# 書体（OFL）と Godot（MIT）は、ライセンスの文も一緒に配る決まり。
cp assets/fonts/OFL*.txt GODOT-LICENSE.txt "$OUT/"
echo "書き出しました: $OUT"
