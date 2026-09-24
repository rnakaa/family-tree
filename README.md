# 家系図 Web アプリ

一族ごとに自分たちでホストできる、ログイン必須の家系図Webアプリです。
家族が写真付きのアイコンをタップして人物を知り、思い出を書き足していける「家族の資料館」を目指しています。

詳しい仕様は [家系図Webアプリ 要件定義書](./家系図Webアプリ%20要件定義書.md) にあります。

## 3手順で立ち上げる

```bash
git clone git@github.com:rnakaa/family-tree.git
cd family-tree
make setup          # .env を作り、秘密鍵を自動生成する
make up             # 本番構成で起動（HTTPSはCaddyが自動取得）
```

つづけて、写真の保存先と最初の管理者を用意します。

```bash
make setup-storage  # Garageのバケットと鍵を作る（表示された2行を .env に貼る）
make init-admin     # 最初のオーナーを作る
make seed           # （任意）デモ用の架空の家系図 約200人
```

`.env` の `SITE_ADDRESS` に独自ドメインを書いておくと、Caddyが証明書を自動で取得します。
メールは開発中 Mailpit（`http://localhost:8026`）に届きます。本番は `SMTP_*` を設定してください。

## 手元でさっと見る

```bash
make demo       # PostgreSQLだけDockerで立て、架空の家系図200人を入れて起動する
make demo-down  # 片付ける
```

`http://localhost:4173` に `demo@example.com` / `familytree1` で入れます。

写真の保存先（`S3_ACCESS_KEY_ID`）を設定していないときに限り、APIが写真を
自分のディスク（`LOCAL_MEDIA_DIR`、既定は `apps/api/.media`）に置き、
imgproxyの代わりにその場で切り出して返します。手元で試すためのもので、
`NODE_ENV=production` では動きません（APIが状態を持つと台数を増やせないため）。

## 開発

```bash
corepack enable
pnpm install
make dev            # Docker で一式（ホットリロード + Mailpit）
```

Docker を使わずに動かす場合は、PostgreSQL 17 を用意して次のようにします。

```bash
export DATABASE_URL=postgres://family:family@localhost:5432/family_tree
export AUTH_SECRET=$(openssl rand -base64 48)
pnpm --filter @family-tree/api db:migrate
pnpm --filter @family-tree/api seed
pnpm --filter @family-tree/api init-admin
pnpm dev            # API :3000 / 画面 :5173
```

| コマンド | 内容 |
| --- | --- |
| `pnpm lint` | 整形と静的解析（Biome） |
| `pnpm -r typecheck` | 型チェック |
| `pnpm -r test` | 単体テスト（配置アルゴリズムのルール検証を含む） |
| `pnpm --filter @family-tree/api test:integration` | 実DBに対するAPIの疎通テスト |
| `pnpm e2e` | 画面の自動テスト（スマホとPCの見た目の差分比較を含む） |
| `pnpm --filter @family-tree/web check:i18n` | 訳漏れの検出 |

`make help` で運用コマンドの一覧が出ます。

## 画面

| 画面 | 内容 |
| --- | --- |
| 家系図 `/` | 写真付きのアイコンをタップして人物を見る。追加・編集・家族のつなぎ直し |
| 年表 `/timeline` | 一族の出来事を4つの見方で：横（拡大縮小できる時間軸と全体図）・縦（時代ごとの章立て）・人生（一人ひとりの生涯の帯）・3D（奥へ進む時の回廊） |
| 地図 `/map` | 出身地と墓地を、地球儀・平面・立体（人数の柱）で見る。親から子への流れと一生の移動を線で重ね、年を動かして一族の広がりを再生できる（MapLibre + OpenStreetMap） |
| ひろば `/plaza` | ログイン中の家族が3Dのアバターで集まる広場。お花畑の真ん中の石畳を歩き回り、手をふる・ジャンプなどの身ぶりができる（three.js / React Three Fiber） |
| ゲームの部屋 `/plaza/:game/:room` | 広場のまわりの入口（チェッカーの家・チェスの塔・トロッコの坑道）の前に立つと「入りますか？」と聞かれ、はいで暗転して部屋へ移る。部屋からはログイン中の人を招待でき、招待された人はどの画面にいても知らせから同じ部屋に入れる |
| チェッカー | 3Dの盤を少し斜めから見下ろして、白と黒のコマで2人が対戦する。取れるときは必ず取る・続けて取る・奥で王になる。コマは持ち上がり、ぴょんと跳ね、取られたコマは盤の外へ転がって積まれる。投了・引き分けの申し出・もう一回ができ、ほかの人は観戦できる |
| チェス | ルールの判定は chess.js（キャスリング・アンパッサン・昇格・チェックメイト・ステイルメイト・千日手）。駒はポーンからキングまで3Dで作り分け、ナイトには目がある。行けるマス・最後の手・チェック（キングがぷるぷる震える）を色で示し、昇格では駒を選ぶ |
| トロッコ | 2〜6人で1台のトロッコに乗り、5問の2択クイズ（言葉・漢字・英語・常識。問題は部屋を作った人の言語で出る）に答える。1問7秒で、残り5秒から大きな数字で数える。みんなトロッコの上を左右に動け、人の多い側へ傾いて進む。間違えると線路が崩れてマグマへ、ちょうど半分に分かれると真っ二つに割れて岩に激突し爆発。5問正解でゴールの宝箱が開き、全員にレアな服が届く |
| きせかえ・プレゼント | 帽子・上着・ズボン（スカート）・メガネ・飾りの5か所に、ふつう／めずらしい／レアの服を着られる（`/plaza/avatar?tab=closet`）。1日1回（日本時間で日付が変わると回復）家族にプレゼントを贈れ、相手が広場にいれば足元に箱が落ちてきて、開けるとぱっと中身が出る。いなければ次に広場へ来たときに届く |
| アバター作り `/plaza/avatar` | 輪郭・髪型36種・眉30種・目40種・鼻20種・口36種・ほっぺ・ほくろ・ひげ・メガネ・体つきを選び、位置や大きさも微調整できる |
| 設定 `/settings` | 表示・言語・端末・メンバーの権限・招待・一族の設定・データの書き出し |

どの画面からでも `Ctrl`/`⌘` + `K`（スマホは下の虫めがね）で、人・ページ・操作をまとめて探せます。

人物に登録する場所は「出身地」と、亡くなった方の「墓地」だけです。住まいは経歴の
項目として文章で残します（以前の出生地・住まい・葬儀の場所のデータは消さずに残し、
画面には出しません）。

地図のタイルは既定で OpenStreetMap の公開タイルを使います。自前のタイル
サーバーを立てる場合は `.env` の `MAP_TILE_ORIGIN` と `VITE_MAP_TILES` を
書き換えてください（CaddyのCSPも同じ値で開きます）。

## 構成

```
apps/
  api/           Hono + Drizzle + Better Auth（APIとWorkerで同じイメージ）
  web/           React 19 + Vite + TanStack Router/Query + Tailwind v4
packages/
  shared/        zodスキーマ、曖昧な日付、氏名の表示、/tree のペイロード型
                 （`@family-tree/shared/pure` は zod を含まない画面向けの入口）
  tree-layout/   家系図の配置アルゴリズム（要件8章）
  plaza/         ひろばの地形・通信の形・ゲームのルール（APIと画面で共有）
infra/
  caddy/         HTTPS・振り分け・セキュリティヘッダー
  garage/        写真の保存（S3互換）
```

プレゼントのように HTTP で受けた出来事は、Postgres の LISTEN / NOTIFY で WebSocket のサーバーへ知らせる（別のコンテナで動いていても届く）。

ひろばの WebSocket（`/api/v1/plaza/ws`）だけは、全員が同じ広場にいる必要があるので
1台の `realtime` サービスが受け持ちます（APIと同じイメージで `node dist/realtime.js`）。
1台で動かす開発環境では、APIが一緒に受けます（`REALTIME_MODE=embedded`、既定）。

APIサーバーは状態を持ちません。セッションはDBに置き、写真はブラウザからS3へ直接
アップロードし、時間のかかる処理はWorkerに回すので、`make scale n=3` で台数を
増やせます。

## 大事にしていること

- **ログインしないと何も見えない。** 写真URLも署名付きで数時間で失効します。
- **壊れない・消えない。** 毎日バックアップし、GEDCOM形式で書き出せます。
  CIでは毎回「バックアップから復元できるか」を試しています。
- **迷わせない。** 名前だけで人を登録でき、質問に1つずつ答えるだけで記録が増えます。
  文字サイズとダークモードを切り替えられます。

## ライセンス

依存ライブラリは商用利用可能なOSSライセンスのみを使っています。
