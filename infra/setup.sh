#!/usr/bin/env bash
# .env と Garage の設定を作り、秘密の値をこのPCの中で生成する（make setup）。
# 値は画面に出さない。もう .env があれば、何も変えない。
#   ふつう              ./infra/setup.sh
#   Cloudflare Tunnel   SITE=family-tree.ren-net.jp ./infra/setup.sh
set -euo pipefail
cd "$(dirname "$0")/.."
umask 077

random() { openssl rand -base64 96 | tr -d '\n/+=' | head -c "$1"; }

if [ -f .env ]; then
  echo ".env はもうあるので、そのままにします（作り直すと、データベースに入れなくなります）。"
else
  tmp=$(mktemp .env.XXXXXX)
  trap 'rm -f "$tmp"' EXIT
  AUTH=$(random 48) PG=$(random 32) KEY=$(openssl rand -hex 32) SALT=$(openssl rand -hex 32)
  # 値をコマンドの引数に出さない（ほかの人の ps に見えないように、標準入力で渡す）。
  sed -f /dev/stdin .env.example > "$tmp" <<SED
s|^AUTH_SECRET=.*|AUTH_SECRET=$AUTH|
s|^POSTGRES_PASSWORD=.*|POSTGRES_PASSWORD=$PG|
s|^IMGPROXY_KEY=.*|IMGPROXY_KEY=$KEY|
s|^IMGPROXY_SALT=.*|IMGPROXY_SALT=$SALT|
s|^HOST_UID=.*|HOST_UID=$(id -u)|
s|^HOST_GID=.*|HOST_GID=$(id -g)|
SED
  if [ -n "${SITE:-}" ]; then
    # 鍵のファイルは、名前（tunnel の ID）だけを見る。中は読まない。
    dir="${CLOUDFLARED_DIR:-$HOME/.cloudflared}" id="${TUNNEL_ID:-}"
    if [ -z "$id" ]; then
      found=$(find "$dir" -maxdepth 1 -name '????????-????-????-????-????????????.json' -printf '%f\n' 2>/dev/null || true)
      if [ "$(grep -c . <<<"$found" || true)" = 1 ]; then id=${found%.json}; fi
    fi
    sed -i \
      -e "s|^SITE_ADDRESS=.*|SITE_ADDRESS=$SITE|" \
      -e "s|^APP_URL=.*|APP_URL=https://$SITE|" \
      -e "s|^SMTP_HOST=.*|SMTP_HOST=|" \
      -e "s|^SMTP_PORT=.*|SMTP_PORT=587|" "$tmp"
    cat >> "$tmp" <<ENV

# --- Cloudflare Tunnel で公開する（docs/DEPLOY_MK1.md） ---------------------
COMPOSE_PROJECT_NAME=family-tree
COMPOSE_FILE=docker-compose.yml:infra/tunnel/docker-compose.yml
TUNNEL_ID=$id
TUNNEL_CREDENTIALS_FILE=$dir/$id.json
# このPCでビルドしたイメージ（make deploy と make rollback が書きかえる）
IMAGE_API=family-tree-api:none
IMAGE_WEB=family-tree-web:none
RELEASE_PREVIOUS=
ENV
    [ -n "$id" ] || echo "tunnel の鍵が1つに決まりませんでした。.env の TUNNEL_ID と TUNNEL_CREDENTIALS_FILE を書いてください。"
  fi
  mv "$tmp" .env
  trap - EXIT
  echo ".env を作りました（秘密の値は、このファイルの中だけにあります）。"
fi
chmod 600 .env

if [ ! -f infra/garage/garage.toml ]; then
  RPC=$(openssl rand -hex 32) ADMIN=$(openssl rand -hex 32)
  sed -f /dev/stdin infra/garage/garage.toml.example > infra/garage/garage.toml <<SED
s|__RPC_SECRET__|$RPC|
s|__ADMIN_TOKEN__|$ADMIN|
SED
  echo "写真の保存先（Garage）の設定を作りました。"
fi
chmod 600 infra/garage/garage.toml
mkdir -p backups/db backups/photos
chmod 700 backups
