# 家系図Webアプリ（要件 11章「Makefileのターゲット」）
# 使い方: make help

SHELL := /bin/bash
COMPOSE ?= docker compose
PROD := $(COMPOSE) --profile prod
DEV := $(COMPOSE) --profile dev
PNPM ?= pnpm
DATE := $(shell date +%Y%m%d-%H%M)

.DEFAULT_GOAL := help
.PHONY: help setup setup-storage dev up down restart scale migrate init-admin seed \
        test lint typecheck e2e build backup restore update logs ps clean

help: ## このヘルプを表示する
	@grep -hE '^[a-zA-Z0-9_-]+:.*?## ' $(MAKEFILE_LIST) \
	  | awk 'BEGIN {FS = ":.*?## "}; {printf "  \033[36m%-16s\033[0m %s\n", $$1, $$2}'

setup: ## .env の雛形をコピーし、秘密鍵を自動生成する
	@if [ -f .env ]; then echo ".env はすでにあります。作り直すときは先に消してください。"; exit 0; fi
	@cp .env.example .env
	@AUTH=$$(openssl rand -base64 48 | tr -d '\n/+=' | head -c 48); \
	 PGPW=$$(openssl rand -base64 32 | tr -d '\n/+=' | head -c 32); \
	 IMGKEY=$$(openssl rand -hex 32); \
	 IMGSALT=$$(openssl rand -hex 32); \
	 sed -i.bak \
	   -e "s|^AUTH_SECRET=.*|AUTH_SECRET=$$AUTH|" \
	   -e "s|^POSTGRES_PASSWORD=.*|POSTGRES_PASSWORD=$$PGPW|" \
	   -e "s|^IMGPROXY_KEY=.*|IMGPROXY_KEY=$$IMGKEY|" \
	   -e "s|^IMGPROXY_SALT=.*|IMGPROXY_SALT=$$IMGSALT|" .env && rm -f .env.bak
	@RPC=$$(openssl rand -hex 32); \
	 ADMIN=$$(openssl rand -hex 32); \
	 sed -e "s|__RPC_SECRET__|$$RPC|" -e "s|__ADMIN_TOKEN__|$$ADMIN|" \
	   infra/garage/garage.toml.example > infra/garage/garage.toml
	@mkdir -p backups
	@echo "できました。.env の SITE_ADDRESS と MAIL_* を確認してから make up してください。"
	@echo "写真の保存先（Garage）は make setup-storage で鍵を発行します。"

setup-storage: ## Garageのバケットと鍵を用意する（発行された鍵を .env に貼る）
	@$(COMPOSE) up -d garage
	@COMPOSE="$(COMPOSE)" ./infra/garage/init.sh

dev: ## 開発環境を起動する（ホットリロード + Mailpit）
	$(DEV) up --build

up: ## 本番環境を起動する
	$(PROD) up -d --build
	@echo "起動しました: $$(grep -E '^APP_URL=' .env | cut -d= -f2-)"

down: ## 停止する
	$(COMPOSE) --profile dev --profile prod down

restart: ## 再起動する
	$(PROD) restart api worker caddy

scale: ## APIサーバーの台数を変える（例: make scale n=3）
	$(PROD) up -d --scale api=$(or $(n),1) api

migrate: ## DBマイグレーションを流す
	$(PROD) run --rm migrate

init-admin: ## 最初の管理者（オーナー）を作る
	$(PROD) run --rm -it api node dist/scripts/init-admin.js

seed: ## デモ用の架空の家系図（約200人）を入れる
	$(PROD) run --rm api node dist/scripts/seed.js

test: ## 単体テストを走らせる
	$(PNPM) -r test

lint: ## 整形と静的解析
	$(PNPM) lint

typecheck: ## 型チェック
	$(PNPM) -r typecheck

e2e: ## 画面の自動テスト（Playwright）
	$(PNPM) e2e

build: ## すべてビルドする
	$(PNPM) build

backup: ## DBのダンプと写真をまとめて保存する
	@mkdir -p backups/db
	$(PROD) exec -T postgres pg_dump -U $$(grep -E '^POSTGRES_USER=' .env | cut -d= -f2-) \
	  --no-owner --no-privileges $$(grep -E '^POSTGRES_DB=' .env | cut -d= -f2-) \
	  | gzip > backups/db/family-tree-$(DATE).sql.gz
	$(PROD) run --rm worker node -e "import('./dist/services/backup.js').then(m=>m.runBackup()).then(r=>console.log(r))"
	@echo "backups/db/family-tree-$(DATE).sql.gz に保存しました"

restore: ## バックアップから復元する（例: make restore file=backups/db/xxx.sql.gz）
	@test -n "$(file)" || (echo "file=バックアップのパス を指定してください"; exit 1)
	@echo "$(file) から復元します。今のデータは消えます。"
	@read -p "続けますか？ [y/N] " ok; [ "$$ok" = "y" ] || exit 1
	$(COMPOSE) up -d postgres
	@sleep 3
	gunzip -c $(file) | $(COMPOSE) exec -T postgres psql -U $$(grep -E '^POSTGRES_USER=' .env | cut -d= -f2-) \
	  -d $$(grep -E '^POSTGRES_DB=' .env | cut -d= -f2-) -v ON_ERROR_STOP=1
	@echo "復元しました。make up で起動してください。"

update: ## 新しいイメージを取得して、バックアップ → マイグレーション → 再起動
	$(MAKE) backup
	$(PROD) pull
	$(PROD) run --rm migrate
	$(PROD) up -d
	@echo "更新しました。"

logs: ## ログを表示する
	$(COMPOSE) --profile dev --profile prod logs -f --tail=200

ps: ## 起動しているサービスを表示する
	$(COMPOSE) --profile dev --profile prod ps

clean: ## 停止してボリュームも消す（データが消えます）
	@read -p "データベースと写真がすべて消えます。続けますか？ [y/N] " ok; [ "$$ok" = "y" ] || exit 1
	$(COMPOSE) --profile dev --profile prod down -v
