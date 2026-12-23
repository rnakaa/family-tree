# 家系図Webアプリ（要件 11章「Makefileのターゲット」）
# 使い方: make help

SHELL := /bin/bash
COMPOSE ?= docker compose
PROD := $(COMPOSE) --profile prod
DEV := $(COMPOSE) --profile dev
PNPM ?= pnpm
DATE := $(shell date +%Y%m%d-%H%M)

.DEFAULT_GOAL := help
.PHONY: help setup setup-storage dev demo demo-setup demo-run demo-down first-login up down restart scale migrate \
        init-admin seed place-names test lint typecheck e2e build backup restore update logs ps clean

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

# --- 手元でさっと見る -------------------------------------------------------
# Docker は PostgreSQL だけ使い、APIと画面はホストで動かす。
# 本番用の .env がなくても動くよう、デモ専用の値をここで渡している。
DEMO_DB ?= family-tree-demo-db
DEMO_DB_PORT ?= 55432
DEMO_API_PORT ?= 3011
DEMO_WEB_PORT ?= 4173
# 同じネットワークのスマホなどからも開くときは DEMO_HOST=0.0.0.0（この端末のIPからのログインも許す）。
DEMO_HOST ?= 127.0.0.1
# そのときは、ディープライン（Godot）が HTTPS でしか動かないので、自己署名の HTTPS で配る（最初に警告が出る）。
DEMO_IPS = $(if $(filter 0.0.0.0,$(DEMO_HOST)),$(shell hostname -I 2>/dev/null | tr ' ' '\n' | grep -v :))
DEMO_SCHEME = $(if $(DEMO_IPS),https,http)
DEMO_ENV = DATABASE_URL=postgres://family:family@localhost:$(DEMO_DB_PORT)/family_tree \
           AUTH_SECRET=demo-secret-demo-secret-demo-secret-1234 \
           NODE_ENV=development LOG_LEVEL=warn \
           APP_URL=$(DEMO_SCHEME)://localhost:$(DEMO_WEB_PORT) \
           EXTRA_ORIGINS=$(subst $(space),$(comma),$(foreach ip,$(DEMO_IPS),https://$(ip):$(DEMO_WEB_PORT)))
comma := ,
space := $(subst ,, )

demo-setup: ## デモ用のDBを立てて、架空の家系図200人とデモアカウント2人を入れる
	@docker rm -f $(DEMO_DB) >/dev/null 2>&1 || true
	@docker run -d --name $(DEMO_DB) \
	  -e POSTGRES_USER=family -e POSTGRES_PASSWORD=family -e POSTGRES_DB=family_tree \
	  -p 127.0.0.1:$(DEMO_DB_PORT):5432 postgres:17-alpine >/dev/null
	@printf 'PostgreSQLの起動を待っています'
	@until docker exec $(DEMO_DB) pg_isready -U family >/dev/null 2>&1; do printf '.'; sleep 1; done; echo ' できました'
	@$(DEMO_ENV) $(PNPM) --filter @family-tree/api db:migrate >/dev/null
	@$(DEMO_ENV) $(PNPM) --filter @family-tree/api seed
	@# 2人とも、家系図のまだ誰にもつながっていない生きている人につなぐ（プレゼントや対決を2人で試せる）。
	@$(DEMO_ENV) USER_EMAIL=demo@example.com USER_PASSWORD=familytree1 USER_NAME=デモ \
	  USER_ROLE=owner USER_LOCALE=ja USER_ALL_ITEMS=1 $(PNPM) --silent --filter @family-tree/api create-user
	@$(DEMO_ENV) USER_EMAIL=demo2@example.com USER_PASSWORD=familytree2 USER_NAME=Test \
	  USER_ROLE=editor USER_LOCALE=en USER_DEEP_LINE_GEAR=1 $(PNPM) --silent --filter @family-tree/api create-user
	@echo
	@echo '  http://localhost:$(DEMO_WEB_PORT)'
	@echo '    demo@example.com  / familytree1  オーナー'
	@echo '    demo2@example.com / familytree2  編集者（2人で試すときは、別のブラウザかシークレットウィンドウで）'
	@echo

demo: demo-setup demo-run ## デモデータで手元に立ち上げる（Ctrl-Cで止める）

demo-run: ## デモ用のDBはそのままで、APIと画面だけ立ち上げる（Ctrl-Cで止める）
	@$(foreach ip,$(DEMO_IPS),echo '  https://$(ip):$(DEMO_WEB_PORT)';)
	@VITE_API_URL=http://localhost:$(DEMO_API_PORT) $(PNPM) --filter @family-tree/web build
	@$(DEMO_ENV) PORT=$(DEMO_API_PORT) $(PNPM) --filter @family-tree/api dev & \
	 API_PID=$$!; trap "kill $$API_PID 2>/dev/null" EXIT INT TERM; \
	 VITE_API_URL=http://localhost:$(DEMO_API_PORT) DEMO_HTTPS=$(if $(DEMO_IPS),1,0) \
	   $(PNPM) --filter @family-tree/web preview --port $(DEMO_WEB_PORT) --host $(DEMO_HOST)

demo-down: ## デモ用のDBを片付ける
	@docker rm -f $(DEMO_DB) >/dev/null 2>&1 || true
	@echo 'デモ用のDBを消しました。'

first-login: ## デモで、最初のログインの流れを最初から試す（新しい招待リンクを作って開く）
	@DEMO_API=http://localhost:$(DEMO_API_PORT) $(PNPM) --silent --filter @family-tree/web first-login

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

place-names: ## 登録済みの場所に、言語ごとの名前を入れる（OpenStreetMapに1か所ずつ問い合わせる）
	$(PROD) run --rm api node dist/scripts/backfill-place-names.js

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
	@# バックアップは表を作るところから入っているので、今の表（とマイグレーションの記録）を先に消す。
	@# 消さないと「もうある」で止まり、復元できない。
	$(COMPOSE) exec -T postgres psql -U $$(grep -E '^POSTGRES_USER=' .env | cut -d= -f2-) \
	  -d $$(grep -E '^POSTGRES_DB=' .env | cut -d= -f2-) -v ON_ERROR_STOP=1 \
	  -c 'drop schema if exists drizzle cascade' -c 'drop schema public cascade' -c 'create schema public'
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
