#!/usr/bin/env bash
# バックアップを、家の中の別のPC（mk2）へ写す・取り戻して確かめる（make から呼ぶ。docs/DEPLOY_MK1.md 4章）。
# 本体（Docker のサービス）には触らない。相手が止まっていても、公開と毎日のバックアップには影響しない。
# 写すのは backups/db と backups/photos だけ。.env（秘密の値）は写さない。
set -euo pipefail
cd "$(dirname "$0")/.."
umask 077

setting() { [ -f .env ] && sed -n "s/^$1=//p" .env | tail -1; }
die() { echo "$*" >&2; exit 1; }
UNIT="${OFFSITE_UNIT:-family-tree-offsite}"
UNITS="${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user"
STATE=backups/.offsite
# 向こうの中のフォルダ。確認用に送るときだけ、OFFSITE_DIR=名前 で本番の写しと分ける。
DIR="${OFFSITE_DIR:-.}"

connect() {
  HOST=$(setting OFFSITE_HOST)
  [ -n "$HOST" ] || die "写す先が決まっていません。先に make offsite-setup を動かしてください。"
  local key port
  key=$(setting OFFSITE_KEY) port=$(setting OFFSITE_PORT)
  # 決めた鍵だけを使い、~/.ssh の設定は読まない。相手の名札は専用のファイルに覚え、変わったらつながない。
  RSH="${OFFSITE_RSH:-ssh -F /dev/null -i '$key' -o IdentitiesOnly=yes -o BatchMode=yes -o ConnectTimeout=15 -o StrictHostKeyChecking=accept-new -o UserKnownHostsFile='$(dirname "$key")/known_hosts' -p ${port:-22}}"
}
pull() { rsync --timeout=300 -e "$RSH" "$@"; }

copy() {
  connect
  local newest
  newest=$(find backups/db -name '*.sql.gz' -size +0 -printf '%f\n' 2>/dev/null | sort | tail -1)
  [ -n "$newest" ] || die "写すバックアップがまだありません（make backup で作れます）。"
  # 写真を先に、データベースをあとに写す。途中で切れても、向こうのデータベースに写真が足りなくならない。
  # 向こうにあるものは消さない（こちらでまちがえて消しても、mk2 には残る）。
  for part in photos db; do
    [ -d "backups/$part" ] || continue
    rsync -rltR --chmod=D700,F600 --exclude='*.partial' --timeout=300 -e "$RSH" "backups/./$part/" "$HOST:$DIR/"
  done
  # 相手に届いたことを、名前を聞いて確かめる。
  pull --list-only "$HOST:$DIR/db/$newest" >/dev/null
  NEWEST=$newest
  # 毎日のバックアップが止まっていたら、古いものを写しただけなので、うまくいったことにしない。
  [ -n "$(find "backups/db/$newest" -mmin -1560)" ] || die "新しいバックアップが、26時間以上できていません（最後は $newest）。"
}

case "${1:-}" in
setup)
  # make offsite-setup host=ユーザー@アドレス port=番号 key=鍵のパス
  [ -f .env ] || die ".env がありません。先に make setup を動かしてください。"
  host=${2:-$(setting OFFSITE_HOST)} port=${3:-$(setting OFFSITE_PORT)} key=${4:-$(setting OFFSITE_KEY)}
  key=${key:-$HOME/.config/family-tree/mk2_backup_ed25519}
  [ -n "$host" ] || die "写す先を host= で指定してください（例: make offsite-setup host=rnaka@192.168.11.25 port=6030）"
  [ -n "${OFFSITE_RSH:-}" ] || [ -r "$key" ] || die "鍵がありません: $key"
  tmp=$(mktemp .env.XXXXXX)
  { grep -v '^OFFSITE_\(HOST\|PORT\|KEY\)=' .env || true
    printf 'OFFSITE_HOST=%s\nOFFSITE_PORT=%s\nOFFSITE_KEY=%s\n' "$host" "${port:-22}" "$key"; } > "$tmp"
  mv "$tmp" .env
  rm -f "$STATE/failed"
  mkdir -p "$UNITS"
  cat > "$UNITS/$UNIT.service" <<UNIT
[Unit]
Description=家系図のバックアップを別のPCへ写す
StartLimitIntervalSec=20h
StartLimitBurst=8

[Service]
Type=oneshot
WorkingDirectory=$PWD
ExecStart="$PWD/infra/offsite.sh" copy
# 相手のPCが止まっていたら、1時間おきにもう一度ためす。
Restart=on-failure
RestartSec=1h
TimeoutStartSec=6h
Nice=15
IOSchedulingClass=idle
UNIT
  cat > "$UNITS/$UNIT.timer" <<UNIT
[Unit]
Description=家系図のバックアップを、毎日 3:00 の分ができたあとに写す

[Timer]
OnCalendar=*-*-* 03:30:00 Asia/Tokyo
Persistent=true

[Install]
WantedBy=timers.target
UNIT
  systemctl --user daemon-reload
  systemctl --user enable --now "$UNIT.timer" 2>/dev/null
  echo "毎日 3:30 に $host へ写します。いますぐ試すときは make offsite-copy"
  [ "$(loginctl show-user "$(id -un)" -p Linger --value 2>/dev/null)" = yes ] \
    || echo "注意：ログインしていない間も動かすには、sudo loginctl enable-linger $(id -un) が要ります。"
  ;;
remove)
  systemctl --user disable --now "$UNIT.timer" 2>/dev/null || true
  rm -f "$UNITS/$UNIT.service" "$UNITS/$UNIT.timer"
  systemctl --user daemon-reload
  echo "自動で写すのをやめました（写したものは、向こうに残っています）。"
  ;;
copy)
  mkdir -p "$STATE"
  exec 9> "$STATE/lock"
  flock -n 9 || die "いま別の写しが動いています。"
  log=$(mktemp) NEWEST=
  trap 'rm -f "$log"' EXIT
  # if の中では set -e が効かないので、別のシェルで動かして結果だけを受け取る。
  set +e
  ( set -e; copy; echo "$NEWEST" > "$STATE/newest" ) 2> "$log"
  code=$?
  set -e
  now=$(date '+%Y-%m-%d %H:%M')
  if [ "$code" = 0 ]; then
    echo "$now（$(cat "$STATE/newest")）" > "$STATE/ok"
    rm -f "$STATE/failed"
    echo "写しました: $(cat "$STATE/ok")"
  else
    cat "$log" >&2
    echo "$now：$(grep -v '^$' "$log" | head -1 | cut -c1-200)" > "$STATE/failed"
    exit "$code"
  fi
  ;;
fetch)
  # 向こうにあって、こちらにないものを、backups/ に戻す（こちらのファイルは書きかえない）。
  connect
  mkdir -p backups/db backups/photos
  for part in photos db; do pull -rlt --chmod=D700,F600 --ignore-existing "$HOST:$DIR/$part/" "backups/$part/"; done
  echo "取り戻しました。いちばん新しいもの: $(find backups/db -name '*.sql.gz' -printf '%f\n' | sort | tail -1)"
  ;;
check)
  # 向こうからまるごと取り戻し、使い捨てのデータベースに戻して、人数と写真の枚数を比べる。
  connect
  mkdir -p "$STATE"
  dir=$(mktemp -d "$STATE/check.XXXXXX")
  trap 'rm -rf "$dir"' EXIT
  newest=$(pull --list-only "$HOST:$DIR/db/" | awk '$NF ~ /\.sql\.gz$/ {print $NF}' | sort | tail -1)
  [ -n "$newest" ] || die "向こうに、バックアップがありません。"
  mkdir "$dir/db" "$dir/photos"
  pull -t "$HOST:$DIR/db/$newest" "$dir/db/"
  pull -rlt "$HOST:$DIR/photos/" "$dir/photos/" || die "写真を取り戻せません。"
  BACKUPS=$dir ./infra/release.sh backup-check
  ;;
status)
  # make status から呼ばれる。ここで失敗しても、ほかの表示は止めない。
  if [ -z "$(setting OFFSITE_HOST || true)" ]; then echo "mk2 への写し: まだ用意していません（make offsite-setup）"; exit 0; fi
  if [ -f "$STATE/ok" ]; then
    echo "mk2 へ最後に写せた日時: $(cat "$STATE/ok")"
    [ -n "$(find "$STATE/ok" -mmin -2880)" ] || echo "  注意：2日以上、写せていません。"
  else echo "mk2 へ最後に写せた日時: まだ一度もありません"; fi
  [ ! -f "$STATE/failed" ] || echo "  失敗しています: $(cat "$STATE/failed")"
  systemctl --user is-active --quiet "$UNIT.timer" || echo "  注意：毎日の自動の写しが動いていません（make offsite-setup）。"
  ;;
*) die "使い方: $0 setup <ユーザー@アドレス> [ポート] [鍵]|copy|check|fetch|status|remove" ;;
esac
