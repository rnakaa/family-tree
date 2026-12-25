#!/usr/bin/env bash
# Garageを使えるようにする（ノードのレイアウト確定 → バケット作成 → 鍵発行）。
# 発行した鍵は .env に直接書き、画面には出さない。もう書いてあれば、そのまま使う。
set -euo pipefail
cd "$(dirname "$0")/../.."
umask 077

COMPOSE="${COMPOSE:-docker compose}"
garage() { $COMPOSE exec -T garage /garage "$@" 2>/dev/null; }
setting() { sed -n "s/^$1=//p" .env | tail -1; }
BUCKET="${S3_BUCKET:-$(setting S3_BUCKET)}"
BUCKET="${BUCKET:-family-photos}"
KEY_NAME=family-tree-app

echo "Garageの起動を待っています..."
for n in $(seq 1 60); do
  if garage status >/dev/null; then break; fi
  if [ "$n" = 60 ]; then echo "Garage が起動しません。make logs で確かめてください。" >&2; exit 1; fi
  sleep 1
done

NODE_ID=$(garage node id -q | cut -d@ -f1)
# まだ役割のないノードだけ、割り当てる（確定した割り当ての版は 1 から始まる）。
if garage layout show | grep -q 'Current cluster layout version: 0'; then
  garage layout assign -z home -c 10G "$NODE_ID" >/dev/null
  garage layout apply --version 1 >/dev/null
fi

garage bucket info "$BUCKET" >/dev/null || garage bucket create "$BUCKET" >/dev/null
garage key info "$KEY_NAME" >/dev/null || garage key create "$KEY_NAME" >/dev/null
garage bucket allow --read --write --owner "$BUCKET" --key "$KEY_NAME" >/dev/null

INFO=$(garage key info "$KEY_NAME" --show-secret)
ACCESS_KEY=$(awk -F': *' '/Key ID/ {print $2}' <<<"$INFO" | tr -d ' ')
SECRET_KEY=$(awk -F': *' '/Secret key/ {print $2}' <<<"$INFO" | tr -d ' ')
if [ -z "$ACCESS_KEY" ] || [ -z "$SECRET_KEY" ]; then
  echo "写真の保存先の鍵を取り出せませんでした。" >&2
  exit 1
fi

tmp=$(mktemp .env.XXXXXX)
trap 'rm -f "$tmp"' EXIT
sed -f /dev/stdin .env > "$tmp" <<SED
s|^S3_ACCESS_KEY_ID=.*|S3_ACCESS_KEY_ID=$ACCESS_KEY|
s|^S3_SECRET_ACCESS_KEY=.*|S3_SECRET_ACCESS_KEY=$SECRET_KEY|
SED
mv "$tmp" .env
trap - EXIT
echo "写真の保存先（バケット $BUCKET）と鍵を用意し、.env に書きました。"
