#!/bin/sh
# 書き出した画面のファイルを、Caddy が配る場所へ置く（web のコンテナが、版を変えるたびに動かす）。
#
# - 前の版の部品（assets）は、使わなくなってから1週間は残す。開いたままの画面が、続きの部品を読めるように。
# - 日付は元のファイルに合わせず、置いた日時にする。前の版に戻したとき、ファイルが古い日付になると、
#   「前に見たときから変わっていない」と答えてしまい、ブラウザや CDN に今の版が残ることがある。
# - 部品を先に、index.html をあとに置く。新しい index.html が、まだ無い部品を指さないように。
set -eu
from=${1:-/dist}
to=${2:-/srv}
mkdir -p "$to/assets"
cd "$to"
# いままで使っていた部品は、きょうで使い終わり（この版でも使うものは、下で残る）。
if [ -f .assets ]; then
  (cd assets && xargs -r touch -c) < .assets
else
  find assets -type f -exec touch {} +
fi
find assets -type f -mtime +7 -delete
rsync -rlp --checksum "$from/assets/" assets/
ls "$from/assets" > .assets
rsync -rlp --checksum --delete --exclude=/assets --exclude=/.assets "$from/" ./
echo '画面のファイルを配置しました'
