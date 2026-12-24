#!/usr/bin/env bash
# このPCでビルドして動かす・前の版へ戻す・バックアップを確かめる（make から呼ぶ。docs/DEPLOY_MK1.md）。
set -euo pipefail
cd "$(dirname "$0")/.."

COMPOSE="${COMPOSE:-docker compose}"
DOCKER="${DOCKER:-docker}"
prod() { $COMPOSE --profile prod "$@"; }
setting() { sed -n "s/^$1=//p" .env | tail -1; }
put() {
  local tmp
  tmp=$(umask 077 && mktemp .env.XXXXXX)
  sed "s|^$1=.*|$1=$2|" .env > "$tmp" && mv "$tmp" .env
}
running() { [ -n "$(prod ps -q --status running "$1" 2>/dev/null)" ]; }
die() { echo "$*" >&2; exit 1; }
[ -f .env ] || die ".env がありません。先に make setup を動かしてください。"

wait_healthy() {
  local service status
  for service in postgres api realtime caddy; do
    for n in $(seq 1 60); do
      status=$($DOCKER inspect -f '{{.State.Health.Status}}' "$(prod ps -q "$service" | head -1)" 2>/dev/null || true)
      [ "$status" = healthy ] && break
      [ "$n" = 60 ] && die "$service が立ち上がりません。make logs で確かめ、make rollback で前の版へ戻せます。"
      sleep 2
    done
  done
}

start() {
  prod up -d --no-build --remove-orphans
  wait_healthy
}

backup() {
  # 動いている worker に頼む。止まっていれば、1回だけ動かす。
  local run="import('./dist/services/backup.js').then((m) => m.runBackup()).then((r) => { console.log('保存しました:', r.file, '/ 写真', r.photos, '枚を追加'); process.exit(0); }).catch((e) => { console.error(e); process.exit(1); })"
  if running worker; then prod exec -T worker node -e "$run"
  else prod run --rm --no-deps worker node -e "$run"; fi
}

# mk2 から取り戻したものを確かめるときは、BACKUPS に別のフォルダを渡す（infra/offsite.sh）。
BACKUPS="${BACKUPS:-backups}"
latest() { find "$BACKUPS/db" -name '*.sql.gz' -size +0 -printf '%f\n' 2>/dev/null | sort | tail -1; }

case "${1:-}" in
deploy)
  [ -n "$(setting S3_ACCESS_KEY_ID)" ] || die "先に make setup-storage を動かしてください。"
  tag=$(date +%Y%m%d-%H%M)-$(git describe --always --dirty --abbrev=8 --exclude '*')
  # データが入っていれば、変える前に必ず取っておく。取れなければ、ここで止まる。
  if running api; then echo "== バックアップ"; backup; fi
  # メモリを使いすぎないよう、1つずつビルドする。
  echo "== ビルド（API）"; $DOCKER build -q -f apps/api/Dockerfile -t "family-tree-api:$tag" .
  echo "== ビルド（画面）"
  tiles=$(setting VITE_MAP_TILES)
  $DOCKER build -q -f apps/web/Dockerfile ${tiles:+--build-arg "VITE_MAP_TILES=$tiles"} -t "family-tree-web:$tag" .
  old=$(setting IMAGE_API); old=${old##*:}
  [ "$old" = none ] || put RELEASE_PREVIOUS "$old"
  put IMAGE_API "family-tree-api:$tag"
  put IMAGE_WEB "family-tree-web:$tag"
  echo "== 起動（$tag）"; start
  # 前の版だけ残し、それより古いイメージは消す。
  for name in family-tree-api family-tree-web; do
    $DOCKER images --format '{{.Repository}}:{{.Tag}}' "$name" \
      | grep -vxF -e "$name:$tag" -e "$name:$(setting RELEASE_PREVIOUS)" \
      | xargs -r $DOCKER rmi >/dev/null 2>&1 || true
  done
  echo "できました。いまの版: $tag / 前の版: $(setting RELEASE_PREVIOUS)"
  ;;
rollback)
  now=$(setting IMAGE_API); now=${now##*:}
  back=$(setting RELEASE_PREVIOUS)
  [ -n "$back" ] || die "前の版がありません。"
  $DOCKER image inspect "family-tree-api:$back" "family-tree-web:$back" >/dev/null 2>&1 || die "前の版のイメージがありません: $back"
  put IMAGE_API "family-tree-api:$back"
  put IMAGE_WEB "family-tree-web:$back"
  put RELEASE_PREVIOUS "$now"
  start
  echo "戻しました。いまの版: $back（データはそのまま。データも戻すときは make restore）"
  ;;
backup) backup ;;
backup-copy)
  to=${2:-}
  [ -n "$to" ] && [ -d "$to" ] || die "コピー先のフォルダを to= で指定してください（例: make backup-copy to=/media/usb/family-tree）"
  [ "$(stat -c %d "$to")" != "$(stat -c %d backups)" ] || echo "注意：コピー先は、同じディスクの中です。ディスクが壊れると、両方なくなります。"
  # 消えたものまで追いかけて消さない（--delete を付けない）。
  if command -v rsync >/dev/null; then rsync -a backups/ "$to/"; else cp -au backups/. "$to/"; fi
  echo "$to にコピーしました。"
  ;;
backup-check)
  # いちばん新しいバックアップを、使い捨てのデータベースに本当に戻してみて、いまの中身と比べる。
  file=${2:-$BACKUPS/db/$(latest)}
  [ -s "$file" ] || die "バックアップがありません。先に make backup を動かしてください。"
  name=family-tree-backup-check-$$
  trap '$DOCKER rm -f "$name" >/dev/null 2>&1 || true' EXIT
  $DOCKER run -d --name "$name" --network none --tmpfs /var/lib/postgresql/data \
    -e POSTGRES_HOST_AUTH_METHOD=trust -e POSTGRES_USER=check -e POSTGRES_DB=check postgres:17-alpine >/dev/null
  # 最初の準備で一度立ち上がり直すので、TCP で答えるまで待つ。
  for n in $(seq 1 60); do
    $DOCKER exec "$name" pg_isready -q -h 127.0.0.1 -U check && break
    [ "$n" = 60 ] && die "確かめる用のデータベースが立ち上がりません。"; sleep 1
  done
  gunzip -c "$file" | $DOCKER exec -i "$name" psql -q -U check -d check -v ON_ERROR_STOP=1 >/dev/null
  count="select 'アカウント ' || (select count(*) from \"user\") || ' / 人物 ' || (select count(*) from persons) || ' / 写真 ' || (select count(*) from photos where processed)"
  echo "確かめたファイル: $file"
  echo "バックアップの中: $($DOCKER exec "$name" psql -U check -d check -tA -c "$count")"
  if running postgres; then
    echo "いま動いている中: $(prod exec -T postgres psql -U "$(setting POSTGRES_USER)" -d "$(setting POSTGRES_DB)" -tA -c "$count")"
  fi
  # 写真のファイルが、記録の数だけそろっているか。
  missing=0
  while read -r key; do
    if [ -n "$key" ] && [ ! -s "$BACKUPS/photos/$key" ]; then missing=$((missing + 1)); fi
  done < <($DOCKER exec "$name" psql -U check -d check -tA -c 'select storage_key from photos where processed and deleted_at is null')
  [ "$missing" = 0 ] || die "写真のファイルが $missing 枚、バックアップにありません。"
  echo "写真のファイル: 記録の数だけ、そろっています。"
  echo "戻せることを確かめました。"
  ;;
restore)
  file=${2:-}
  [ -s "$file" ] || die "file=バックアップのパス を指定してください（例: make restore file=backups/db/$(latest)）"
  gunzip -t "$file" || die "壊れたファイルです: $file"
  echo "$file から戻します。いまのデータベースの中身は、このファイルのものに置き換わります。"
  if [ "${YES:-}" != 1 ]; then read -rp "続けますか？ [y/N] " ok; [ "$ok" = y ] || exit 1; fi
  if running api; then echo "== 念のため、いまの中身も取っておきます"; backup; fi
  prod stop api realtime worker
  prod up -d --no-build postgres garage
  for _ in $(seq 1 60); do prod exec -T postgres pg_isready -q -h 127.0.0.1 && break; sleep 1; done
  # 消すところから入れるところまでを1つにまとめる。途中で失敗したら、元のまま残る。
  {
    echo 'drop schema if exists drizzle cascade; drop schema if exists pgboss cascade; drop schema public cascade; create schema public;'
    gunzip -c "$file"
  } | prod exec -T postgres psql -q --single-transaction -v ON_ERROR_STOP=1 \
    -U "$(setting POSTGRES_USER)" -d "$(setting POSTGRES_DB)" >/dev/null
  echo "== 写真（足りないものだけ戻す）"
  prod run --rm --no-deps worker node dist/scripts/restore-photos.js
  start
  echo "戻しました。"
  ;;
status)
  echo "いまの版: $(setting IMAGE_API) / 前の版: $(setting RELEASE_PREVIOUS)"
  $COMPOSE --profile prod --profile tunnel ps --format 'table {{.Service}}\t{{.Status}}\t{{.Ports}}'
  echo "最後のバックアップ: $(latest || true)"
  if running worker; then echo "写真のバックアップ: $(find backups/photos -type f | wc -l) 枚"; fi
  ./infra/offsite.sh status || true
  df -h . | awk 'NR==2 {print "ディスクの空き: " $4 "（" $5 " 使用中）"}'
  if [ -n "$($COMPOSE --profile tunnel ps -q --status running cloudflared 2>/dev/null)" ]; then echo "公開: しています（$(setting APP_URL)）"; else echo "公開: していません"; fi
  ;;
*) die "使い方: $0 deploy|rollback|backup|backup-copy <先>|backup-check [ファイル]|restore <ファイル>|status" ;;
esac
