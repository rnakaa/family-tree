# 家系図 Web アプリ — 家族の資料館

<p align="center">
  <img src="docs/images/plaza.jpg" alt="ひろば：家族がアバターで集まる3Dの広場" width="900">
</p>

**一族ごとに自分たちでホストする、ログイン必須の家系図Webアプリです。**
写真付きのアイコンをたたいて人を知り、思い出を書き足し、年表と地図で一族の歩みをたどり、
ひろばではアバターになって家族と集まれます。日本語・英語・ロシア語で使えます。

[![CI](https://github.com/rnakaa/family-tree/actions/workflows/ci.yml/badge.svg)](https://github.com/rnakaa/family-tree/actions/workflows/ci.yml)
![React 19](https://img.shields.io/badge/React-19-61dafb)
![three.js](https://img.shields.io/badge/three.js-R3F-000000)
![PostgreSQL 17](https://img.shields.io/badge/PostgreSQL-17-336791)
![Self-hosted](https://img.shields.io/badge/self--hosted-yes-2ea44f)

## できること

### 家系図と、ひとりひとりのページ

<img src="docs/images/tree.jpg" alt="家系図と人物のページ" width="900">

名前だけで人を登録でき、夫婦・親子・再婚・養子もそのまま描けます。
人を押すと、基本・家族・経歴・エピソード・写真のページが開きます。
質問に1つずつ答えるだけで、その人の記録が少しずつ増えていきます。

### 年表 — 一族の歩みを、1本の巻物で

<img src="docs/images/timeline.jpg" alt="年表" width="900">

生まれた日・結婚した日・旅立った日を、章に分けた巻物でたどれます。章は、日本語では元号ごと、英語とロシア語では西暦の10年ごとです。
日本語は縦書きで右から左へ、英語とロシア語は横書きで左から右へ進みます。
「自分の家系」と「それ以外」で絞り込めます。

### 地図 — 生まれた場所と、眠る場所

<img src="docs/images/map.jpg" alt="地図（地球儀）" width="900">

出身地と墓地を、地球儀・平面・立体で見られます。
線は、いま生きている家族どうしのつながりです。年を動かすと、一族が土地に広がっていく様子が再生されます。

### ひろば — アバターで家族と集まる

<img src="docs/images/plaza-walk.webp" alt="ひろばを歩いて、手をふる" width="640">

顔のパーツを選んで自分のアバターを作り、ログインしている家族と3Dの広場で会えます。
季節や家族の誕生日で、広場の見た目が変わります。1日1回、家族にプレゼントを贈れます。

<p>
  <img src="docs/images/plaza-winter.jpg" alt="冬の夜のひろば" width="445">
  <img src="docs/images/avatar.jpg" alt="アバター作り" width="445">
</p>

### ゲーム — チェス・チェッカー・みんなで答えるトロッコ

<p>
  <img src="docs/images/chess.jpg" alt="チェスの対局" width="445">
  <img src="docs/images/trolley-ride.webp" alt="トロッコに乗り、2択のクイズで正しい道へ進む" width="445">
</p>

広場のまわりの入口の前に立つと、ゲームの部屋に入れます。ログインしている家族を招いて、
チェスやチェッカーで対戦したり、1〜6人で1台のトロッコに乗って2択のクイズに答えたりできます。

### はじめての人にやさしく

<img src="docs/images/tour.jpg" alt="はじめての案内：ナビの「年表」が光り、「年表」へ行きましょうと出ている" width="900">

ログインすると家系図が開きます。みんなで遊ぶ「ゲーム」へは、メニューの端のボタンを1回押すだけで行き来できます。
招待から初めてログインした人には、「ここを押しましょう」と画面をめぐる案内が出ます。
ひろばに初めて入ったときは、歩き方や遊び方を案内します。どちらも設定から見直せます。
文字の大きさ・明るい画面と暗い画面・言語も、設定からいつでも変えられます。

## 3分で試す

```bash
git clone git@github.com:rnakaa/family-tree.git && cd family-tree
make demo       # PostgreSQLだけDockerで立て、架空の家系図200人を入れて起動する
make demo-down  # 片付ける
```

`http://localhost:4173` に、次のどちらかで入れます。どちらも家系図の中の、生きている人につながっています。

| アカウント | パスワード | 役割 |
| --- | --- | --- |
| `demo@example.com` | `familytree1` | オーナー |
| `demo2@example.com` | `familytree2` | 編集者 |

ひろばのプレゼントやゲームを2人で試すときは、片方を別のブラウザかシークレットウィンドウで開いてください
（同じブラウザの2つのタブでは、ログインが入れ替わってしまいます）。
英語やロシア語の画面は、ログイン画面の下の言語の切り替えで試せます。

<img src="docs/images/login.jpg" alt="ログイン画面" width="600">

## 自分の家族で使う

```bash
make setup          # .env を作り、秘密鍵を自動生成する
make up             # 本番構成で起動（HTTPSはCaddyが自動取得）
make setup-storage  # 写真の保存先（Garage）のバケットと鍵を作り、.env に書く
make init-admin     # 最初のオーナーを作る。あとは画面から家族を招待する
```

`.env` の `SITE_ADDRESS` に独自ドメインを書いておくと、Caddyが証明書を自動で取得します。
メールは本番では `SMTP_*` を設定してください（開発中は Mailpit `http://localhost:8026` に届きます）。
`make help` で運用コマンドの一覧が出ます。

ルーターを開けずに、家のPCから Cloudflare Tunnel で公開する手順（更新・巻き戻し・バックアップも）は
[docs/DEPLOY_MK1.md](docs/DEPLOY_MK1.md) にあります。

## しくみ

```mermaid
flowchart LR
  browser["ブラウザ<br/>React 19 · three.js · MapLibre"] -->|HTTPS| caddy["Caddy<br/>HTTPS・振り分け"]
  caddy --> web["画面<br/>（静的ファイル）"]
  caddy --> api["API<br/>Hono · Better Auth"]
  caddy -->|WebSocket| realtime["realtime<br/>ひろばとゲーム"]
  api --> db[("PostgreSQL")]
  realtime --> db
  api -. LISTEN / NOTIFY .-> realtime
  worker["Worker<br/>写真の加工・メール・バックアップ"] --> db
  api --> s3[("写真<br/>Garage（S3互換）")]
  browser -->|署名付きURL| s3
```

| 置き場所 | 中身 |
| --- | --- |
| `apps/api` | Hono + Drizzle + Better Auth（API・Worker・realtime で同じイメージ） |
| `apps/web` | React 19 + Vite + TanStack Router/Query + Tailwind v4 |
| `packages/tree-layout` | 家系図の配置アルゴリズム |
| `packages/plaza` | ひろばの地形・通信の形・ゲームのルール（サーバーと画面で共有） |
| `packages/shared` | 型・曖昧な日付・氏名の表示・一族の名前 |

## 大事にしていること

- **ログインしないと何も見えない。** 写真のURLも署名付きで、数時間で失効します。
- **壊れない・消えない。** 毎日バックアップし、GEDCOM形式で書き出せます。CIでは毎回「バックアップから復元できるか」を試しています。
- **迷わせない。** 名前だけで人を登録でき、質問に1つずつ答えるだけで記録が増えます。
- **自分たちで持つ。** 家族のデータは、一族が用意したサーバーの中だけにあります。写真の位置情報は取り込むときに消します。

## もっと詳しく

- 開発と運用のしおり（コマンド・画面の細かい仕様・構成）：[docs/DEVELOPMENT.md](docs/DEVELOPMENT.md)
- 仕様：[家系図Webアプリ 要件定義書](./家系図Webアプリ%20要件定義書.md)
- これからの予定：[issue #11](https://github.com/rnakaa/family-tree/issues/11)

## In English

A self-hosted, login-only family tree app — a small archive for one family.
Browse the tree with photo icons, collect memories by answering questions one at a time,
follow the family's history on a timeline and a globe, and meet each other as avatars in a 3D plaza
with chess, checkers and a co-op trolley quiz. New members get a guided tour on their first sign-in.
Available in Japanese, English and Russian.
Try it locally with `make demo` and sign in at `http://localhost:4173` as `demo@example.com` / `familytree1`.

## ライセンス

依存ライブラリは、商用利用できるOSSライセンスのものだけを使っています。
