# 家系図 — 家族の資料館

<p align="center">
  <img src="docs/images/hero.webp" alt="夜の地球儀。陸が光の点で描かれ、家族の出身地に灯りがともり、線でつながっている" width="900">
</p>

**一族ごとに自分たちで動かす、ログインした家族だけの家系図アプリです。**
生まれた土地は地球儀の灯りになり、思い出は一人ひとりのページに残り、歩みは1本の年表になります。
日本語・英語・ロシア語で使えます。

![React 19](https://img.shields.io/badge/React-19-61dafb)
![three.js](https://img.shields.io/badge/three.js-R3F-000000)
![PostgreSQL 17](https://img.shields.io/badge/PostgreSQL-17-336791)
![Self-hosted](https://img.shields.io/badge/self--hosted-yes-2ea44f)

[地図](#地図) ・ [ほかにできること](#ほかにできること) ・ [3分で試す](#3分で試す) ・ [自分の家族で使う](#自分の家族で使う) ・ [しくみ](#しくみ) ・ [もっと詳しく](#もっと詳しく) ・ [English](#in-english)

> このページの画像は、すべて架空の家系図（デモのデータ）で撮っています。

## 地図

生まれた場所と、眠る場所を、夜の地球儀にともる灯りで見られます。
琥珀色の灯りが出身地、青白い灯りと輪が墓地です。線は、いま生きている家族どうしを出身地で結んでいます。

<img src="docs/images/map-globe.webp" alt="地図の画面。左に見え方の切り替え、真ん中に夜の地球儀、下に年を動かす棒がある" width="900">

### 一族の広がりを再生

下の再生ボタンを押すと、いちばん古い人が生まれた年から今年まで、年が進んでいきます。
だれかが生まれた土地に灯りがともり、散らばった光の点が集まって地名になります。

<img src="docs/images/map-play.webp" alt="年が進むにつれて地球儀に灯りが増え、光の点が集まって地名になっていく様子" width="800">

初めて地図を開いたときには、地球に灯りが広がっていく短い演出も流れます。「はじめから見る」で、いつでも見直せます。

### 3つの見え方

地球儀のほかに、平面と立体があります。寄っていくと、道や町の名前まで載った細かい地図が浮かんできます。

| 平面 | 立体 |
| --- | --- |
| <img src="docs/images/map-flat.webp" alt="平面の地図。世界中の出身地が1枚で見える" width="440"> | <img src="docs/images/map-relief.webp" alt="立体の地図。人数の柱が日本列島に立っている" width="440"> |
| 世界中の出身地を、1枚で見渡せます。 | 人数が柱の高さになります。下が出身地、上が墓地です。 |

### 地図に出すには

1. 家系図で人を押し、その人のページの編集を開きます。
2. 「出身地」で地名を探して選びます。亡くなった方には「墓地」も入れられます。
3. 地図を開くと、その場所に灯りがともっています。灯りを押すと、そこで生まれた人と、そこに眠る人が並びます。

<sub>細かい地図のデータ © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap への貢献者</a>。陸の形は Natural Earth（パブリックドメイン）。</sub>

## ほかにできること

### 家系図と、一人ひとりのページ

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/tree-dark.webp">
  <img src="docs/images/tree.webp" alt="家系図。写真つきの丸いアイコンが線でつながっている" width="900">
</picture>

名前だけで人を登録でき、夫婦・親子・再婚・養子も、そのまま図になります。
画面は明るい色と暗い色から選べます。

<img src="docs/images/person.webp" alt="人を押すと開くページ。基本・家族・経歴・エピソード・写真に分かれている" width="900">

人を押すと、基本・家族・経歴・エピソード・写真のページが開きます。
ときどき出る質問に1つずつ答えるだけで、その人の記録が少しずつ増えていきます。

### 年表

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/timeline-dark.webp">
  <img src="docs/images/timeline.webp" alt="年表。元号ごとに分かれた縦書きの巻物" width="900">
</picture>

生まれた日・結婚した日・旅立った日を、1本の巻物でたどれます。
日本語では縦書きで元号ごと、英語とロシア語では横書きで10年ごとに分かれます。
「自分の家系」と「それ以外」で絞り込めます。

### ひろば

<img src="docs/images/plaza.webp" alt="春のひろば。噴水のまわりに石畳が広がり、アバターが2人いる" width="900">

自分のアバターを作り、ログインしている家族と3Dの広場で会えます。
季節や家族の誕生日で広場の見た目が変わり、1日1回、家族にプレゼントを贈れます。

| 冬の夜のひろば | アバター作り |
| --- | --- |
| <img src="docs/images/plaza-winter.webp" alt="雪の降る夜のひろば" width="440"> | <img src="docs/images/avatar.webp" alt="顔のパーツを選んでアバターを作る画面" width="440"> |

<img src="docs/images/plaza-walk.webp" alt="アバターで、噴水のまわりを歩く" width="640">

### ゲーム

| チェス | トロッコ |
| --- | --- |
| <img src="docs/images/chess.webp" alt="チェスの対局" width="440"> | <img src="docs/images/trolley-ride.webp" alt="トロッコに乗り、2択のクイズで正しい道へ進む" width="440"> |
| チェスとチェッカーで、2人で対戦します。 | 1〜6人で1台に乗り、2択のクイズに答えて進みます。 |

広場のまわりの入口の前に立つと、ゲームの部屋に入れます。ログインしている家族を招いて遊べます。

### ログインと、はじめての案内

| 最初の演出 | ログイン |
| --- | --- |
| <img src="docs/images/opening.webp" alt="光の点で描かれたクリスマスツリーとプレゼントの箱" width="440"> | <img src="docs/images/login.webp" alt="ログイン画面。左に光の点で描いた地球、右に入力欄" width="440"> |
| 初めて開いた端末で、1回だけ流れます。 | 初めての人は、上の「はじめての方」から登録します。 |

使えるのは、招かれた家族だけです。登録のしかたは2つあります。

- **家族の合言葉**：オーナーが決めた合言葉を家族に送ります。受け取った人は、それを入れて自分で登録します。
- **招待リンク**：オーナーが1人ずつ作って渡します。7日間、1回だけ使えます。

登録すると、まず「家系図の中の、あなたはどなたですか？」とたずねます。自分を選ぶか、まだいなければその場で足せます。
そのあと、「ここを押しましょう」と画面をめぐる案内が始まります。

| 自分を選ぶ | はじめての案内 |
| --- | --- |
| <img src="docs/images/claim.webp" alt="家系図の中の自分を選ぶ画面" width="440"> | <img src="docs/images/tour.webp" alt="ナビの「年表」が光り、「年表」へ行きましょうと出ている" width="440"> |

次からは、ログインするとすぐに家系図が開きます。「ゲーム」へは、メニューの端のボタンで行き来できます。
文字の大きさ・明るさ・言語は、設定からいつでも変えられます。案内も、設定から見直せます。

## 3分で試す

```bash
git clone git@github.com:rnakaa/family-tree.git && cd family-tree
corepack enable && pnpm install
make demo       # PostgreSQLだけDockerで立て、架空の家系図200人を入れて起動する
make demo-down  # 片付ける
```

`http://localhost:4173` に、次のどちらかで入れます。どちらも家系図の中の、生きている人につながっています。

| アカウント | パスワード | 役割 |
| --- | --- | --- |
| `demo@example.com` | `familytree1` | オーナー |
| `demo2@example.com` | `familytree2` | 編集者 |

- 2人で試すときは、片方を別のブラウザかシークレットウィンドウで開いてください（同じブラウザの2つのタブでは、ログインが入れ替わります）。
- 英語やロシア語の画面は、ログイン画面の下の言語の切り替えで試せます。

## 自分の家族で使う

```bash
make setup          # .env を作り、秘密鍵を自動生成する
make up             # 本番構成で起動（HTTPSはCaddyが自動取得）
make setup-storage  # 写真の保存先（Garage）のバケットと鍵を作り、.env に書く
make init-admin     # 最初のオーナーを作る。あとは画面から家族を招く
```

- `.env` の `SITE_ADDRESS` に独自ドメインを書いておくと、Caddyが証明書を自動で取得します。
- メールは本番では `SMTP_*` を設定してください（開発中は Mailpit `http://localhost:8026` に届きます）。
- `make help` で運用コマンドの一覧が出ます。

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

- 開発と運用のしおり（コマンド・画面の細かい仕様・構成・画像の撮り直し）：[docs/DEVELOPMENT.md](docs/DEVELOPMENT.md)
- 公開と世話の手順：[docs/DEPLOY_MK1.md](docs/DEPLOY_MK1.md)
- 仕様：[家系図Webアプリ 要件定義書](./家系図Webアプリ%20要件定義書.md)
- 使っている素材の出典：[docs/CREDITS.md](docs/CREDITS.md)
- これからの予定：[issue の一覧](https://github.com/rnakaa/family-tree/issues)

## In English

A self-hosted, login-only family tree app: a small archive for one family. Available in Japanese, English and Russian.

<img src="docs/images/map-globe-en.webp" alt="The map: a night globe drawn in points of light, with a lamp for each birthplace" width="900">

- **Map.** Every birthplace is a lamp on a night globe, and lines connect living relatives. Press play to watch the family
  spread across the world year by year, as scattered points of light gather into place names. There are flat and 3D views too.
  To add someone, open their page and choose a birthplace.
- **Tree and pages.** Browse the tree, and collect memories by answering questions one at a time.
- **Timeline.** Follow the family's history along a single scroll.
- **Plaza and games.** Meet as avatars in a 3D plaza, and play chess, checkers and a co-op trolley quiz.
- **Joining.** Only invited family can sign up, with a family passphrase or a personal link. Newcomers pick themselves
  in the tree, then get a guided tour.

Try it locally: run `corepack enable && pnpm install`, then `make demo`, and sign in at `http://localhost:4173`
as `demo@example.com` / `familytree1`. All pictures on this page use made-up demo data.

**License.** Copyright (C) 2026 rnakaa. Licensed under the [GNU AGPL v3](LICENSE) or any later version (`AGPL-3.0-or-later`).
If you distribute a modified version, or let people use one over a network, share its source under the same license.
Fonts, images and other third-party material keep their own licenses: see [docs/CREDITS.md](docs/CREDITS.md).

<sub>Detailed map data © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>.</sub>

## ライセンス

Copyright (C) 2026 rnakaa

[GNU AGPL v3](LICENSE) か、それより後の版（`AGPL-3.0-or-later`）で使えます。手を加えたものを配るときや、ネットワーク越しに
使ってもらうときは、そのソースコードも同じライセンスで公開してください。
書体・画像などの素材と依存ライブラリは、それぞれ元のライセンスのままです（素材の一覧は [docs/CREDITS.md](docs/CREDITS.md)）。
