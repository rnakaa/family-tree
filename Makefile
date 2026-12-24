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
        init-admin place-names test lint typecheck e2e build backup backup-check backup-copy offsite-setup \
        offsite-copy offsite-check offsite-fetch offsite-remove restore update \
        deploy rollback status publish unpublish check-open check-close logs ps clean

help: ## このヘルプを表示する
	@grep -hE '^[a-zA-Z0-9_-]+:.*?## ' $(MAKEFILE_LIST) \
	  | awk 'BEGIN {FS = ":.*?## "}; {printf "  \033[36m%-16s\033[0m %s\n", $$1, $$2}'

setup: ## .env を作り、秘密鍵を自動生成する（Tunnel で公開するなら SITE=ドメイン を付ける）
	@SITE="$(SITE)" ./infra/setup.sh

setup-storage: ## 写真の保存先（Garage）のバケットと鍵を用意し、.env に書く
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
	$(COMPOSE) --profile dev --profile prod --profile tunnel down

restart: ## 再起動する
	$(PROD) restart api worker caddy

scale: ## APIサーバーの台数を変える（例: make scale n=3）
	$(PROD) up -d --scale api=$(or $(n),1) api

migrate: ## DBマイグレーションを流す
	$(PROD) run --rm migrate

init-admin: ## 最初の管理者（オーナー）を作る
	$(PROD) run --rm -it api node dist/scripts/init-admin.js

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

# --- 公開しているサーバーの世話（docs/DEPLOY_MK1.md） -----------------------
RELEASE = COMPOSE="$(COMPOSE)" ./infra/release.sh

deploy: ## このPCでビルドして、新しい版を動かす（先にバックアップを取る）
	@$(RELEASE) deploy

rollback: ## 1つ前の版に戻す（データはそのまま）
	@$(RELEASE) rollback

backup: ## DBのダンプと写真をまとめて保存する（毎日3時にも自動で動く）
	@$(RELEASE) backup

backup-check: ## いちばん新しいバックアップを、使い捨てのDBに戻して確かめる
	@$(RELEASE) backup-check $(file)

backup-copy: ## バックアップを別のディスクへ写す（例: make backup-copy to=/media/usb/family-tree）
	@$(RELEASE) backup-copy "$(to)"

offsite-setup: ## 毎日のバックアップを別のPCへ自動で写す（例: make offsite-setup host=rnaka@192.168.11.25 port=6030）
	@./infra/offsite.sh setup "$(host)" "$(port)" "$(key)"

offsite-copy: ## いますぐ、別のPCへ写す
	@./infra/offsite.sh copy

offsite-check: ## 別のPCから取り戻し、使い捨てのDBに戻して、人数と写真の枚数を確かめる
	@COMPOSE="$(COMPOSE)" ./infra/offsite.sh check

offsite-fetch: ## 別のPCから、こちらにないバックアップを backups/ に取り戻す
	@./infra/offsite.sh fetch

offsite-remove: ## 自動で写すのをやめる
	@./infra/offsite.sh remove

restore: ## バックアップから復元する（例: make restore file=backups/db/xxx.sql.gz）
	@$(RELEASE) restore "$(file)"

update: ## 新しいソースを取ってきて、ビルドして動かす（先にバックアップを取る）
	git pull --ff-only
	@$(MAKE) deploy

status: ## いまの版・動き・最後のバックアップ・公開しているかを表示する
	@$(RELEASE) status

publish: ## 外に公開する（Cloudflare Tunnel につなぐ）
	$(COMPOSE) --profile prod --profile tunnel up -d --no-build cloudflared

unpublish: ## 外からの入口を閉じる（中は動いたまま）
	$(COMPOSE) --profile tunnel rm -sf cloudflared

check-open: ## 公開せずに、このPCのブラウザ（http://127.0.0.1:8088）で確かめる
	$(COMPOSE) -f docker-compose.yml -f infra/tunnel/docker-compose.yml -f infra/tunnel/local-check.yml --profile prod up -d --no-build caddy

check-close: ## check-open で開けた口を閉じる
	$(PROD) up -d --no-build caddy

logs: ## ログを表示する
	$(COMPOSE) --profile dev --profile prod --profile tunnel logs -f --tail=200

ps: ## 起動しているサービスを表示する
	$(COMPOSE) --profile dev --profile prod --profile tunnel ps

clean: ## 停止してボリュームも消す（データが消えます）
	@read -p "データベースと写真がすべて消えます。続けますか？ [y/N] " ok; [ "$$ok" = "y" ] || exit 1
	$(COMPOSE) --profile dev --profile prod --profile tunnel down -v
