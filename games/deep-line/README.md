# ディープライン（DEEP LINE）

糸を伸ばすほど、世界の秘密に近づく釣りゲーム（rnakaa/family-tree#61）。Godot 4.7 で作り、
ドット絵は Aseprite の Lua スクリプトで描く。

いまは試作（MVP）：港と、浅瀬（0〜50m）・中層（50〜200m）の2ゾーン、魚10種類と「変な形の金属片」、
お店の強化3種類（リール・ライン・ロッド）、1人で遊ぶ。記録は端末に保存する（ひろばとはまだつないでいない）。

## 遊ぶ

```sh
godot --path games/deep-line            # 窓で遊ぶ
godot --path games/deep-line -- --fresh # 記録を消して、はじめから
```

ブラウザで遊ぶ（Web に書き出して、手元で配る）：

```sh
cd games/deep-line
godot --headless --export-release "Web" build/web/index.html
python3 -m http.server 8765 --directory build/web   # http://127.0.0.1:8765/?lang=ja
```

| 場面 | キー | マウス・指 |
| --- | --- | --- |
| 投げる | Space を長押しして、はなす | 「投げる」か海の上を長押しして、はなす |
| 潜る | ←→（A・D）で左右、↑（W）で上へ | 左右に動かしたい所を押す／「巻く」で上へ／「あげる」で船に戻る |
| 掛ける | 「いまだ！」が出たら Space | どこかを押す |
| 引き上げる | Space を押しているあいだ巻く | 押しているあいだ巻く |

糸のゲージ（右）が赤いまま巻きつづけると切れ、ゆるめすぎる（灰色のまま）と逃げられる。
魚の力（黄色）が減るほど、引きが弱くなる。大物はロッドとラインを強くしないと上がらない。

## 作り

| 場所 | 中身 |
| --- | --- |
| `data/fish.json` | 魚（出る深さ・時間帯・出やすさ・大きさ・売り値・引きの強さ・暴れ方・3言語の名前と図鑑の文） |
| `data/zones.json` | ゾーン（深さの範囲・名前・暗さ） |
| `data/upgrades.json` | お店の道具（段階ごとの値と値段） |
| `data/i18n.json` | 画面の言葉（ja・en・ru） |
| `art/src/*.lua` | ドット絵を描くスクリプト（パレット・陰とディザ・縁取り・アニメーション） |
| `art/aseprite/*.aseprite` | ドット絵の正本（Aseprite で開ける） |
| `assets/sprites/*.png・json` | 書き出したスプライトシートと、コマ・タグ（Godot が読む） |
| `scripts/main.gd` | 1回の釣り（水の上 → 潜る → 掛ける → 引き上げる → 結果）と見た目 |
| `scripts/reel_model.gd` | 引き上げるときの決まり（糸の張り・魚の力・切れる・逃げる） |
| `scripts/ui.gd` | 画面の上のもの（ゲージ・ボタン・結果・お店・図鑑） |
| `scripts/*.gdshader` | 空と海の色（深さで変わる、ディザで段に）と、深さの暗さ（ルアーのライト） |

魚を1匹足すには、`data/fish.json` に1つ足し、`art/src/fish.lua` の `F.specs` に体の形と色を足して、
`sh art/build.sh` で描き直す（Aseprite が要る）。

画面の大きさは 480×270 で、整数倍に拡大する。字は DotGothic16（OFL、`assets/fonts/OFL.txt`）。

## テスト

```sh
godot --headless --path games/deep-line --script res://tests/run_tests.gd
```

データ（3言語・深さ・絵）、出る魚の選び方、引き上げの決まり（力まかせではマグロは切れ、道具と
張りの加減で釣れる）、お店と図鑑、本物の画面でのひと通り（食いつき → 掛ける → 巻く → 図鑑）を確かめる。

開発用に、場面から始めたり画面を保存したりできる：

```sh
godot --path games/deep-line -- --state=reel --fish=tuna --depth=150 --time=night
godot --path games/deep-line -- --state=dex --shot=/tmp/dex.png
```
