# ひろばの3Dのしくみ

ひろば（`/plaza`）の見た目を直すときに読むものです。地形・ぶつかる所・入口の場所は `packages/plaza` が決め、
ここで説明するものは見た目だけを作ります。

## 素材の作り方

どちらも結果をコミットしてあるので、ふだんは作り直す必要はありません。

| すること | コマンド | できるもの |
| --- | --- | --- |
| 質感の絵を作り直す | `pnpm --filter @family-tree/web assets:surfaces` | `surfaces-color.webp`・`surfaces-normal.webp`（10種類の絵。Poly Haven から取りに行く） |
| 建物と小物の形を作り直す | `pnpm --filter @family-tree/web assets:world` | `world.bin`（形・陰り・道と草の下絵・灯りの地図） |

- 形は `apps/web/scripts/plaza-assets/buildings.ts`（建物）と `square.ts`（噴水・ベンチ・街灯・敷石・幹・岩）に書きます。
  試すときは `assets:world --rays=8` にすると陰りの計算が粗くなって速く、`--count` なら三角形の数だけを出します。
- `packages/plaza` で入口・建物・ベンチ・街灯・木の場所を変えたら、`assets:world` で作り直します。
  忘れると `look/world.test.ts` が落ちます。
- 新しいゲームの入口は、形を作るまで、ありあわせの小屋が立ちます（`world/Portals.tsx`）。

## 描き方

| 物 | 場所 | 描き方 |
| --- | --- | --- |
| 建物・噴水・ベンチ・街灯・敷石・幹 | `world/Structures.tsx` | 全部を1つの形と1つの材質にまとめ、1回で描く。頂点ごとに、材質の番号・色・粗さ・光り方・風のゆれ・陰りを持つ |
| 地面 | `world/Ground.tsx` | 1枚の上に草・道・石畳を描き分ける。石畳は計算で描くので、近づいてもぼやけない |
| 草・花・木 | `world/Grass.tsx`・`Meadow.tsx`・`Trees.tsx` | 同じ形をまとめて描く。草はカメラの先だけに生え、人が通るとよける |
| 水 | `world/Water.tsx` | 空を映す水面と、水の幕と、しぶき |
| 光 | `look/Light.tsx`・`look/atmosphere.ts` | 時刻・季節・天気から、太陽・空・かすみ・街灯・色の調子を決める |

- 街灯やランタンは `pointLight` を使いません。灯りが届く明るさを1枚の絵（灯りの地図）に焼いてあり、
  どの材質も `patch()`（`look/surface.ts`）の中で1回読むだけです。ひろばに置く新しい物は `soft()` で材質を作ると、
  同じ光が当たります。
- 圧縮した3Dの形式（Draco・Meshopt・KTX2）は使っていません。ほどくのに WebAssembly が要り、本番の
  Content-Security-Policy（`script-src 'self'`）で止まるためです。代わりに、並べ替えて gzip した独自の形にしています。

チェス・チェッカーの盤と、部屋の待合は、`look/RoomLight.tsx`（窓からの日ざしと、ニスへの映りこみ）で照らし、
木目・床板・敷物の絵は `games/wood.ts` がその場で描きます（読みこむ絵はありません）。

## 画質の3段階

`quality.ts` が端末から選びます。高い・ふつうでは、こま送りが2秒続けて遅いと `look/pace.ts` が、
画面の細かさ・草・影の描き直しを1段ずつ減らします。

| 段階 | 端末 | 違い |
| --- | --- | --- |
| 高い | PC | 影を動きに合わせて描き直す。木や石の反射とでこぼこあり |
| ふつう | スマホ・タブレット | 影は動かない物だけを1度描いて使い回す。草・花・木を減らす |
| 軽い | GPU のない端末 | 反射とでこぼこを省き、細かい部品を描かない |

## 見た目と速さを比べる

デモを立ち上げてから、決まった角度・季節・時刻で撮ります。

```sh
SCREENSHOT_BASE_URL=http://localhost:4173 pnpm --filter @family-tree/web exec \
  tsx scripts/plaza-shots.ts shots --quality=high            # 絵だけ
  # --only=summer-noon-wide,night  撮るものをしぼる
  # --measure                      1こまの時間も測る
```
