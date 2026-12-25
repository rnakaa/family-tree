# mk-1 から公開する手順

家のPC（mk-1）で動かし、Cloudflare Tunnel を通して <https://family-tree.ren-net.jp> で家族に公開します。
ルーターのポートは開けません。このPCで待ち受けるポートも、1つも増えません。

```text
家族のブラウザ ──HTTPS──> Cloudflare <──(このPCから外へつなぐ)── cloudflared ─> Caddy ┬> 画面
                                                                                    ├> API・ひろば(WebSocket)
                                                                                    └> 写真（/img・/s3）
                            外からは届かない： PostgreSQL・Garage の管理・メトリクス・worker
```

写真も同じ名前（`/s3/…` で送り、`/img/…` で見る）で済むので、写真用の別の名前は要りません。

## 1. はじめて公開する

下のコマンドは、ふつうのユーザーのまま動かします（root で打つものは [6](#6-root-で打つもの) に分けました）。
`docker` が権限で止まるときは、一度ログアウトして入り直してください（docker グループに入ったのを反映するため）。

```bash
git clone git@github.com:rnakaa/family-tree.git ~/family-tree-prod
cd ~/family-tree-prod

make setup SITE=family-tree.ren-net.jp   # .env を作り、秘密の値をこのPCの中で生成する（画面には出ない）
make setup-storage                       # 写真の保存先を用意する
make deploy                              # ビルドして起動する（初回は数分）。まだ外からは見えない
make init-admin                          # 最初のオーナーを作る（下の説明）
make backup && make backup-check         # バックアップを取り、本当に戻せるかを確かめる
make publish                             # ここではじめて公開される
```

- **`make init-admin` は、オーナー本人が打ちます。** メールアドレス・お名前・言語・パスワード（2回）を聞かれます。
  パスワードは画面にも、コマンドの履歴にも、ログにも残りません。だれかに伝える必要もありません。
- tunnel の鍵は `~/.cloudflared/<ID>.json` を読み取り専用で使います。複製も、リポジトリへの保存もしません。
  `make setup` が ID を1つに決められなかったときは、`.env` の `TUNNEL_ID` と `TUNNEL_CREDENTIALS_FILE` を書きます。
- 公開する前に自分だけで見たいときは `make check-open`（`127.0.0.1` だけで開く）、終わったら `make check-close`。
- **`.env` は、別の場所（パスワード管理アプリなど）にも控えてください。** このPCが壊れたとき、
  バックアップだけでは戻せない設定（データベースと写真の鍵）が入っています。

### 家族を招く

メールの設定（SMTP）がなくても、どちらの方法も使えます。

| 方法 | 使いどき |
| --- | --- |
| 家族の合言葉（設定 → メンバー → 家族の合言葉） | 家族みんなに同じ文を1つ送る。`/join` で合言葉を入れると、自分で登録できる。みんな、はじめから「編集者」になり、オーナーに知らせが届く。権限・家系図の人物とのつながりは、あとからオーナーが決める |
| 招待リンク（設定 → メンバー → 招待リンクを作る） | 1人ずつ。権限（選ばなければ「編集者」）と、家系図のどの人かを先に決めて渡す。7日間・1回だけ使える |

- 登録が済んだら、合言葉は「受け付けを止める」で止めておくと安心です。いる人には影響しません。
- 合言葉の間違いは、同じ家から15分に10回、全体で1時間に100回で止まります。だれかがわざと間違え続けると、
  そのあいだ家族も合言葉では登録できません。そのときは招待リンクを使ってください（こちらは止まりません）。
- 知らない人が登録したら、メンバーの一覧の「ログインを止める」を押し、合言葉を変えます。
- パスワードを忘れた人には、メンバーの一覧の「再設定リンク」を作って渡します。

## 2. ふだんの世話

| すること | コマンド |
| --- | --- |
| いまの版・動き・最後のバックアップ・公開中かを見る | `make status` |
| ログを見る | `make logs` |
| 新しい版にする | `make update`（ソースを取ってきて、バックアップ → ビルド → 入れ替え） |
| 1つ前の版に戻す | `make rollback`（もう一度打つと、新しいほうへ戻る） |
| 外からの入口をすぐ閉じる | `make unpublish`（中は動いたまま。開けるのは `make publish`） |
| 全部止める | `make down` |

- 更新の途中では、1分ほどつながらないことがあります。
- 開いたままの画面は、更新しても前の版に戻しても、数分以内に気づいて今の版へ変わります（入力中やゲーム中は、
  「新しい版があります」と出るだけ）。家族に読み込み直しを頼む必要はありません。
- `make rollback` が戻すのはアプリだけです。データの形が大きく変わる更新のあとで、データも戻したいときは、
  更新の直前に自動で取ったバックアップから `make restore` します（そのあとの書き込みは失われます）。

## 3. 再起動したとき

PCが再起動しても、停電から戻っても、Docker と一緒に全部のサービスが自動で立ち上がります
（`docker` は自動起動になっていて、どのサービスも `restart: unless-stopped`）。ログインし直す必要はありません。

- `make unpublish` や `make down` で自分で止めたものは、止まったままです。
- このPCが眠ると公開も止まります。mk-1 は `sleep.target` を止めてあるので、いまは眠りません。

## 4. バックアップ

- 毎日 3:00 に、データベースを `backups/db/` に、増えた写真を `backups/photos/` に保存します。
  失敗すると、メールの設定があればオーナーに届きます。なければ `make status` の「最後のバックアップ」で確かめます。
- `make backup-check` は、いちばん新しいものを使い捨てのデータベースへ本当に戻し、人数や写真の枚数を比べます。
  月に1回は動かしてください。

### 家の中の別のPC（mk2）へ、毎日写す

mk-1 のディスクは1台だけなので、`backups/` だけでは、ディスクが壊れたときに両方なくなります。
毎日 3:30 に、データベースと写真の分を mk2 の `~/family_tree_backup/` へ自動で写します。はじめに一度だけ用意します。

```bash
make offsite-setup host=rnaka@192.168.11.25 port=6030   # 毎日の予定を入れる（root は要らない）
make offsite-copy                                       # いますぐ1回写す
make offsite-check                                      # mk2 から取り戻し、使い捨てのDBに戻して確かめる
make status                                             # 「mk2 へ最後に写せた日時」が出る
```

- mk2 に入るのは、専用の鍵（`~/.config/family-tree/mk2_backup_ed25519`）だけです。mk2 の側では、
  この鍵でできることを `~/family_tree_backup` の中の読み書きだけに絞り、消すことはできないようにします。
  公開鍵（`.pub` のほう）を、mk2 の `~/.ssh/authorized_keys` に次の形の1行で入れておきます。

  ```text
  command="/usr/bin/rrsync -no-del /home/rnaka/family_tree_backup",restrict ssh-ed25519 AAAA…
  ```

- mk2 が止まっていても、公開と毎日のバックアップには影響しません。1時間おきに7回までためし、だめなら次の日にまた写します。
  写せなかったぶんは、次に写せたときにまとめて入ります。失敗は `make status` に理由といっしょに出ます。
- mk-1 で消したものも、mk2 には残ります。古いものは自動では消えないので、年に一度ほど mk2 の空きを見てください。
- **`.env` は写しません**（秘密の値が入っているため）。mk2 の写しだけではデータベースと写真の鍵の設定は戻らないので、
  1章のとおり `.env` を別に控えておいてください。写しには家族の記録がそのまま入っているので、mk2 も家族だけが触れるPCにしておきます。
- `make offsite-check` は、mk2 にあるいちばん新しいものと写真を全部取り戻し、アカウント・人物・写真の数を、いま動いている
  ものと並べて表示します。写真のファイルが1枚でも足りなければ失敗します。月に1回は動かしてください。
- やめるときは `make offsite-remove`。動いた記録は `journalctl --user -u family-tree-offsite` で見られます。

USB のディスクなどにも写すときは `make backup-copy to=/media/usb/family-tree` を使います。

### 復元する

```bash
ls backups/db/                                   # 戻したい日を選ぶ
make restore file=backups/db/<選んだファイル>      # いまの中身も念のため取ってから、入れ替える
```

`backups/` の中身を失ったときは、先に `make offsite-fetch` で mk2 から取り戻します（こちらにないものだけを足します）。

mk-1 のディスクが壊れたときは、専用の鍵も一緒になくなります。mk2 にふつうにログインして、
`rsync -a ~/family_tree_backup/ 新しいPC:family-tree-prod/backups/` のように、`backups/` へ直接写してください。

別のPCに移すときは、控えておいた `.env` と `backups/` を新しい置き場所に入れ、`make setup`（`.env` はそのまま使う）→
`make setup-storage` → `make deploy` → `make restore file=…` の順です。古いほうは先に `make unpublish` します。

## 5. 安全のしくみ

- 外に出ているのは、画面・API・ひろば・写真だけ。ログインなしで答える API は、ログイン・再設定・招待・合言葉の口だけで、
  どの口をだれが使えるかは `apps/api/test/access.itest.ts` が全部を見張ります（口を足すと、決めるまでテストが落ちます）。
- 自由登録は閉じています。検索エンジンには載りません（`robots.txt` と `noindex`）。
- ログイン・再設定コード・招待・合言葉には回数の制限があります。接続元は Cloudflare が付ける値だけで数えます。
- 写真の位置情報は、届いたあとに消します。iPhone の HEIC は JPEG に変えて置きかえます。
- デモのアカウントと架空の家系図は、本番のイメージには入りません。

## 6. root で打つもの

いまの mk-1 では、公開のために root で打つものは**ありません**（Docker は入っていて、自動起動も有効です）。
ただし、次の2つは root が要るので、オーナーが打ってください。

```bash
sudo reboot                      # 公開の前に一度。戻ったら make status で、全部が動いていることを見る
sudo apt update && sudo apt upgrade   # OS と Docker の更新。月に1回ほど
```

確かめたいときだけ：

```bash
systemctl is-enabled docker      # enabled と出ればよい（ちがえば sudo systemctl enable docker）
```

## 7. 困ったとき

| 見えるもの | すること |
| --- | --- |
| Cloudflare の 1033 や 530 のエラー | tunnel がつながっていない。`make status` を見て `make publish` |
| 502 | 中のサービスが立ち上がっていない。`make logs`、直前に更新したなら `make rollback` |
| 写真だけ送れない | `.env` の `APP_URL` が `https://family-tree.ren-net.jp` か、`make logs` の garage を見る |
| `make deploy` がバックアップで止まる | ディスクの空き（`make status`）と、`backups/` の持ち主が自分かを見る |
