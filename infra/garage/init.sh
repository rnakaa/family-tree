#!/usr/bin/env sh
# Garageを使えるようにする（ノードのレイアウト確定 → バケット作成 → 鍵発行）。
# 出力された鍵は .env の S3_ACCESS_KEY_ID / S3_SECRET_ACCESS_KEY に入れる。
set -eu

COMPOSE="${COMPOSE:-docker compose}"
BUCKET="${S3_BUCKET:-family-photos}"

echo "Garageの起動を待っています..."
for _ in $(seq 1 60); do
  if $COMPOSE exec -T garage /garage status >/dev/null 2>&1; then break; fi
  sleep 2
done

NODE_ID=$($COMPOSE exec -T garage /garage node id -q | cut -d@ -f1)
echo "ノード: $NODE_ID"

if ! $COMPOSE exec -T garage /garage layout show 2>/dev/null | grep -q "$NODE_ID"; then
  $COMPOSE exec -T garage /garage layout assign -z home -c 10G "$NODE_ID"
  $COMPOSE exec -T garage /garage layout apply --version 1
fi

$COMPOSE exec -T garage /garage bucket create "$BUCKET" 2>/dev/null || true

KEY_JSON=$($COMPOSE exec -T garage /garage key create family-tree-app 2>/dev/null || $COMPOSE exec -T garage /garage key info family-tree-app --show-secret)
ACCESS_KEY=$(echo "$KEY_JSON" | grep -i "Key ID" | awk '{print $NF}')
SECRET_KEY=$(echo "$KEY_JSON" | grep -i "Secret key" | awk '{print $NF}')

$COMPOSE exec -T garage /garage bucket allow --read --write --owner "$BUCKET" --key family-tree-app

cat <<MSG

Garageの準備ができました。次の2行を .env に書いてください。

S3_ACCESS_KEY_ID=$ACCESS_KEY
S3_SECRET_ACCESS_KEY=$SECRET_KEY

MSG
