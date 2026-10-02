#!/bin/sh
# ドット絵を描き直して、Godot が読むスプライトシート（PNG）と JSON（コマとアニメーションのタグ）に書き出す。
#   sh art/build.sh
# 正本は art/aseprite/*.aseprite（Aseprite で開いて手で直してもよい。直したら、描き直しの前に
# build.lua の元の決めごとも直すこと。描き直すと上書きされる）。
set -eu
cd "$(dirname "$0")/.."
ROOT="$(pwd)"
ASEPRITE="${ASEPRITE:-aseprite}"

if [ "${1:-}" != "--export-only" ]; then
  "$ASEPRITE" --batch --script-param root="$ROOT" --script art/src/build.lua
fi

mkdir -p assets/sprites
for file in art/aseprite/*.aseprite; do
  name="$(basename "$file" .aseprite)"
  "$ASEPRITE" --batch "$file" \
    --sheet "assets/sprites/$name.png" \
    --data "assets/sprites/$name.json" \
    --format json-array --sheet-type horizontal --list-tags \
    --filename-format '{frame}' >/dev/null
  # 見本（4倍に大きくした1コマ目。見て確かめる用で、ゲームでは使わない）。
  "$ASEPRITE" --batch "$file" --frame-range 0,0 --scale 4 \
    --save-as "art/preview/$name.png" >/dev/null 2>&1 || true
done
echo "書き出しました: $(ls assets/sprites/*.png | wc -l) 枚"
