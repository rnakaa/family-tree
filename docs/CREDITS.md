# 使っている素材の出典

公開と再配布ができるライセンスのものだけを使います。担当ごとに見出しを作って足してください。
ここに挙げた他の人の素材は、このリポジトリのライセンス（AGPL-3.0-or-later）ではなく、それぞれ元のライセンスのままです。

## 書体

すべて SIL Open Font License 1.1 です。[@fontsource](https://fontsource.org/) のファイルを、自分のサーバーから配っています
（組み立ては `apps/web/scripts/fonts.ts`）。ライセンスの全文は、画面と一緒に `/fonts-license.txt` で配ります。

| 書体 | 使っているところ | 作者 | 出典 |
| --- | --- | --- | --- |
| Inter | 画面の文字（英字・キリル文字・数字） | The Inter Project Authors | <https://github.com/rsms/inter> |
| Noto Sans JP | 画面の文字（日本語） | Google Inc. | <https://github.com/notofonts/noto-cjk> |
| Shippori Mincho（しっぽり明朝） | 見出し・人の名前（日本語・英字） | The Shippori Mincho Project Authors | <https://github.com/fontdasu/ShipporiMincho> |
| Noto Serif JP | しっぽり明朝にない字 | Google Inc. | <https://github.com/notofonts/noto-cjk> |
| Noto Serif | 見出し・人の名前（キリル文字） | The Noto Project Authors | <https://github.com/notofonts/latin-greek-cyrillic> |
| Yuji Syuku | 年表の元号の筆文字（日本語） | The Yuji Project Authors（片岡佑之） | <https://github.com/Kinutafontfactory/Yuji> |

## 最初の演出・ログイン

| 素材 | 使っているところ | 作者 | ライセンス | 出典 |
| --- | --- | --- | --- | --- |
| Natural Earth 1:110m Land | 最初の演出の地球（`apps/web/src/components/lights/globe.png`。`apps/web/scripts/bake-lattice-globe.ts` で焼いたもの） | Natural Earth | パブリックドメイン | <https://www.naturalearthdata.com/> / <https://github.com/topojson/world-atlas> |

クリスマスツリーとプレゼントの箱の灯りの絵（`apps/web/src/components/lights/yule.ts`）と、アプリのアイコン（`apple-touch-icon.png`・`icon-192.png`・
`icon-512.png`・`favicon.svg`）は、このリポジトリのために自作したものです。

## 地図

| 素材 | 使っているところ | 作者 | ライセンス | 出典 |
| --- | --- | --- | --- | --- |
| Natural Earth 1:50m Countries | 地図の陸と国境（`apps/web/src/components/map/night-world.webp`。`apps/web/scripts/bake-night-map.ts` で焼いたもの） | Natural Earth | パブリックドメイン | <https://www.naturalearthdata.com/> / <https://github.com/topojson/world-atlas> |
| OpenStreetMap | 寄ったときの細かい地図（リポジトリには入れず、開いたときに読む。出典は地図の上に出す） | OpenStreetMap への貢献者 | ODbL 1.0 | <https://www.openstreetmap.org/copyright> |

## トロッコのクイズの画像

`apps/web/public/quiz/` の WebP。どれもパブリックドメインか CC0 で、縮小・切り抜き・形式の変換をしました。
ファイル名から答えが分からないように、中身と関係のない名前にしています。

| ファイル | もとの題名 | 作者 | ライセンス | URL |
|---|---|---|---|---|
| 05b95620.webp | PIA20513 - Basking in Light | NASA/JPL-Caltech/Space Science Institute | Public domain | <https://commons.wikimedia.org/wiki/File:PIA20513_-_Basking_in_Light.jpg> |
| e1f3896f.webp | Io highest resolution true color | NASA / JPL / University of Arizona | Public domain | <https://commons.wikimedia.org/wiki/File:Io_highest_resolution_true_color.jpg> |
| 09217335.webp | NASA-Apollo8-Dec24-Earthrise-b | NASA / Bill Anders | Public domain | <https://commons.wikimedia.org/wiki/File:NASA-Apollo8-Dec24-Earthrise-b.jpg> |
| bc7b2ea8.webp | Apollo 11 bootprint 2 | NASA | Public domain | <https://commons.wikimedia.org/wiki/File:Apollo_11_bootprint_2.jpg> |
| de9921bd.webp | Candlespace | NASA Marshall Space Flight Center (NASA-MSFC) | Public domain | <https://commons.wikimedia.org/wiki/File:Candlespace.jpg> |
| 59fd8f94.webp | Pluto in True Color - High-Res | NASA/Johns Hopkins University Applied Physics Laboratory/Southwest Research Institute/Alex | Public domain | <https://commons.wikimedia.org/wiki/File:Pluto_in_True_Color_-_High-Res.jpg> |
| 19292df1.webp | Eyeing the Richat Structure (1212324) | NASA Earth Observatory/Lauren Dauphin | Public domain | <https://commons.wikimedia.org/wiki/File:Eyeing_the_Richat_Structure_(1212324).jpg> |
| f7fcf1d2.webp | Hyperion false color | The original uploader was Tablizer at English Wikipedia. Later versions were uploaded by C | Public domain | <https://commons.wikimedia.org/wiki/File:Hyperion_false_color.jpg> |
| 5c0cc456.webp | Dramatic plumes, both large and small, spray water ice out from many locations along the f | NASA/JPL-Caltech/Space Science Institute | Public domain | <https://commons.wikimedia.org/wiki/File:Dramatic_plumes,_both_large_and_small,_spray_water_ice_out_from_many_locations_along_the_famed_tiger_stripes_near_the_south_pole_of_Saturn%E2%80%99s_moon_Enceladus_in_this_image_released_on_Feb_23_(newly-found-organics-in-enceladus-plumes).jpg> |
| 60b88cc9.webp | Wilson A. Bentley, Snowflake, c. 1905, Gelatin silver printing-out-paper print, 10.1 x 7.6 | Wilson A. Bentley | Public domain | <https://commons.wikimedia.org/wiki/File:Wilson_A._Bentley,_Snowflake,_c._1905,_Gelatin_silver_printing-out-paper_print,_10.1_x_7.6_cm,_MoMA,_393.2006.png> |
| cea93566.webp | Salt2 | Chhe (talk) | Public domain | <https://commons.wikimedia.org/wiki/File:Salt2.JPG> |
| bc2a9cc2.webp | Sea horse | 不明（Commons に作者の記載なし） | Public domain | <https://commons.wikimedia.org/wiki/File:Sea_horse.jpg> |
| 3c3c0341.webp | Axolotl-2193331 1280 | LaDameBucolique | CC0 | <https://commons.wikimedia.org/wiki/File:Axolotl-2193331_1280.webp> |
| ba279dfa.webp | Dumbo octopus Mona Canyon 13 April 2015 | NOAA Office of Ocean Exploration and Research, Océano Profundo 2015: Exploring Puerto Rico | Public domain | <https://commons.wikimedia.org/wiki/File:Dumbo_octopus_Mona_Canyon_13_April_2015.png> |
| b89eccbf.webp | Schuhschnabel | Bildflut | CC0 | <https://commons.wikimedia.org/wiki/File:Schuhschnabel.jpg> |
| 1036ec9f.webp | Platypus (Ornithorhynchus anatinus). First Description 1799 | Frederick Polydore Nodder | CC0 | <https://commons.wikimedia.org/wiki/File:Platypus_(Ornithorhynchus_anatinus)._First_Description_1799.jpg> |
| 18f5f048.webp | British Mermaids Purse | Ryan4314 | Public domain | <https://commons.wikimedia.org/wiki/File:British_Mermaids_Purse.jpg> |
| 9edc0d36.webp | The Glass Frog (Centrolenella colymbiphyllum) has skin so translucent that you can watch i | Carl C. Hansen, Smithsonian Institution | Public domain | <https://commons.wikimedia.org/wiki/File:The_Glass_Frog_(Centrolenella_colymbiphyllum)_has_skin_so_translucent_that_you_can_watch_its_heart_beating.jpg> |
| ab8e0109.webp | Atlantic horseshoe crab (Limulus polyphemus) | Kaldari | CC0 | <https://commons.wikimedia.org/wiki/File:Atlantic_horseshoe_crab_(Limulus_polyphemus).jpg> |
| 4cbaff89.webp | CASHEW FRUIT | Preetti Sri | CC0 | <https://commons.wikimedia.org/wiki/File:CASHEW_FRUIT.jpg> |
| 8b1876ab.webp | Cocoa Pods | Photo by Medicaster. | Public domain | <https://commons.wikimedia.org/wiki/File:Cocoa_Pods.JPG> |
| 89eeafc2.webp | Vanilla planifolia 1 | Everglades National Park | Public domain | <https://commons.wikimedia.org/wiki/File:Vanilla_planifolia_1.jpg> |
| a3795354.webp | Crocus sativus, saffron (35) | Emilie40 | CC0 | <https://commons.wikimedia.org/wiki/File:Crocus_sativus,_saffron_(35).jpg> |
| 322659df.webp | Cassia bark (2) | Fumikas Sagisavas | CC0 | <https://commons.wikimedia.org/wiki/File:Cassia_bark_(2).jpg> |
| fb47e27a.webp | Lithops hookeri | Kelvinsong | CC0 | <https://commons.wikimedia.org/wiki/File:Lithops_hookeri.png> |
| 28463bf4.webp | Van Gogh - Starry Night - Google Art Project | Vincent van Gogh | Public domain | <https://commons.wikimedia.org/wiki/File:Van_Gogh_-_Starry_Night_-_Google_Art_Project.jpg> |
| fdf2c066.webp | Meisje met de parel | Johannes Vermeer | Public domain | <https://commons.wikimedia.org/wiki/File:Meisje_met_de_parel.jpg> |
| 0d8798a7.webp | Vertumnus årstidernas gud målad av Giuseppe Arcimboldo 1591 - Skoklosters slott - 91503 | Giuseppe Arcimboldo | Public domain | <https://commons.wikimedia.org/wiki/File:Vertumnus_%C3%A5rstidernas_gud_m%C3%A5lad_av_Giuseppe_Arcimboldo_1591_-_Skoklosters_slott_-_91503.jpg> |
| e807ac93.webp | A Sunday on La Grande Jatte, Georges Seurat, 1884 | Georges Seurat | Public domain | <https://commons.wikimedia.org/wiki/File:A_Sunday_on_La_Grande_Jatte,_Georges_Seurat,_1884.jpg> |
| 053a7e94.webp | Peru Machu Picchu Sunrise 2 | Allard Schmidt (The Netherlands) | Public domain | <https://commons.wikimedia.org/wiki/File:Peru_Machu_Picchu_Sunrise_2.jpg> |
| a7f279c5.webp | PetraAymx | Aymx at English Wikipedia | Public domain | <https://commons.wikimedia.org/wiki/File:PetraAymx.JPG> |
| 42d21a25.webp | The Rosetta Stone | Donald Macbeth（写真） | Public domain | <https://commons.wikimedia.org/wiki/File:The_Rosetta_Stone.jpg> |
| 975be9c6.webp | Qin Terracotta Warriors 06 | Gary Lee Todd, Ph.D. | CC0 | <https://commons.wikimedia.org/wiki/File:Qin_Terracotta_Warriors_06.jpg> |
| a1575bee.webp | The Ancient Quipu Plate XXII | Leslie Leland Locke | Public domain | <https://commons.wikimedia.org/wiki/File:The_Ancient_Quipu_Plate_XXII.jpg> |
| f7e5920e.webp | Planispheric Astrolabe MET DP105325 | Muhammad Zaman al-Munajjim al-Asturlabi | CC0 | <https://commons.wikimedia.org/wiki/File:Planispheric_Astrolabe_MET_DP105325.jpg> |
| c17f0048.webp | Hurdy gurdy | Fenevad at English Wikipedia | Public domain | <https://commons.wikimedia.org/wiki/File:Hurdy_gurdy.jpg> |
| 999bdb68.webp | Didgeridoo | User Thomasgl on de.wikipedia | Public domain | <https://commons.wikimedia.org/wiki/File:Didgeridoo.jpg> |
| 57540894.webp | Ene mbira | Zanzambira at English Wikipedia | Public domain | <https://commons.wikimedia.org/wiki/File:Ene_mbira.jpg> |
| 60c6f325.webp | TJDW Stonehenge 20111107 | Tristan J. Wilson | CC0 | <https://commons.wikimedia.org/wiki/File:TJDW_Stonehenge_20111107.tif> |
| abc7979a.webp | Baobab tree near Kondoa, Tanzania (2006) | Ljhlusko | CC0 | <https://commons.wikimedia.org/wiki/File:Baobab_tree_near_Kondoa,_Tanzania_(2006).jpg> |
| e8174209.webp | Weaver Bird Nest Closeup | Thecodemachine | CC0 | <https://commons.wikimedia.org/wiki/File:Weaver_Bird_Nest_Closeup.jpg> |
| 1ff933f2.webp | Macho y hembra alimentan pichon flamenco | Evelyndemartino | CC0 | <https://commons.wikimedia.org/wiki/File:Macho_y_hembra_alimentan_pichon_flamenco.jpg> |
| 975c500c.webp | Otters floating (48750225662) | USFWS Pacific Southwest Region | Public domain | <https://commons.wikimedia.org/wiki/File:Otters_floating_(48750225662).jpg> |
| 2ba5d7b4.webp | Manatee with calf.PD - colour corrected | Galen Rathbun | Public domain | <https://commons.wikimedia.org/wiki/File:Manatee_with_calf.PD_-_colour_corrected.jpg> |
| 7876c9f9.webp | Frozen soap bubble behind fir twigs (Unsplash BojuZpqw4zM) | aaronburden Aaron Burden from Baltimore, Maryland, USA. | CC0 | <https://commons.wikimedia.org/wiki/File:Frozen_soap_bubble_behind_fir_twigs_(Unsplash_BojuZpqw4zM).jpg> |
| d44941ed.webp | Amber.insect.800pix.050203 | Adrian Pingstone | Public domain | <https://commons.wikimedia.org/wiki/File:Amber.insect.800pix.050203.jpg> |
| 42157ea0.webp | Pyrite 60608 | Vassil | Public domain | <https://commons.wikimedia.org/wiki/File:Pyrite_60608.jpg> |
| 47f64249.webp | Writing ball keyboard 3 | 不明（Commons に作者の記載なし） | Public domain | <https://commons.wikimedia.org/wiki/File:Writing_ball_keyboard_3.jpg> |
| 60cb1ac2.webp | Relaxing (220953757) | João Cautela | CC0 | <https://commons.wikimedia.org/wiki/File:Relaxing_(220953757).jpeg> |
| 1d796af4.webp | Resplendent quetzal in Costa Rica 01 | Bernard Gagnon | CC0 | <https://commons.wikimedia.org/wiki/File:Resplendent_quetzal_in_Costa_Rica_01.jpg> |
| 96653189.webp | Pipa MET DP216711 | The Metropolitan Museum of Art | CC0 | <https://commons.wikimedia.org/wiki/File:Pipa_MET_DP216711.jpg> |

次の7枚は、このリポジトリのために自分で描いた図です: `a18e43ab.webp`、`56176070.webp`、`b4a85fcd.webp`、`d8cb9761.webp`、`127f964c.webp`、`4185e47f.webp`、`df8e86bf.webp`

問題の事実を確かめたページは、問題ごとに `apps/api/src/realtime/trolley-bank/` の `source` にあります。

## 家系図・人物の編集・年表

年表の巻物の紙・金の砂子・七宝の縁・霞・水引・梅の花は、CSS と SVG で自作したものです。

## ひろばの3Dの質感

`apps/web/src/components/plaza/assets/surfaces-color.webp` と `surfaces-normal.webp` は、次の10種類の写真の素材を
`apps/web/scripts/plaza-assets/surfaces.ts` で縮め、むらをならして1枚に並べたものです。どれも Poly Haven の CC0（パブリックドメイン相当）です。

| 素材 | 使っているところ | 作者 | ライセンス | 出典 |
| --- | --- | --- | --- | --- |
| Painted Plaster Wall | 漆喰の壁 | Amal Kumar | CC0 | <https://polyhaven.com/a/painted_plaster_wall> |
| Rock 08 | 石積み・石畳・噴水 | Rob Tuytel | CC0 | <https://polyhaven.com/a/rock_08> |
| Oak Veneer 01 | 板・ベンチ・看板 | Jenelle van Heerden | CC0 | <https://polyhaven.com/a/oak_veneer_01> |
| Rough Wood | 柱と梁・屋根板 | Rob Tuytel | CC0 | <https://polyhaven.com/a/rough_wood> |
| Rock Surface | 鉄（街灯・ランタン・金具） | Amal Kumar | CC0 | <https://polyhaven.com/a/rock_surface> |
| Rough Linen | 布（お店の日よけ・旗） | colormass、Rico Cilliers | CC0 | <https://polyhaven.com/a/rough_linen> |
| Rock Boulder Dry | 岩・坑道の山 | Dimitrios Savva、Rico Cilliers | CC0 | <https://polyhaven.com/a/rock_boulder_dry> |
| Bark Brown 02 | 木の幹 | Rob Tuytel | CC0 | <https://polyhaven.com/a/bark_brown_02> |
| Leafy Grass | 野原 | Charlotte Baglioni | CC0 | <https://polyhaven.com/a/leafy_grass> |
| Gravel Ground 01 | 道の土と砂利 | Rob Tuytel | CC0 | <https://polyhaven.com/a/gravel_ground_01> |

建物・噴水・ベンチ・街灯・木・花・草などの形（`world.bin` と画面の中で作るもの）、葉の絵、空と雲は、
このリポジトリのために自作したものです。

## ディープライン

書体のライセンスの全文は `games/deep-line/assets/fonts/` に、Godot のものは `games/deep-line/GODOT-LICENSE.txt` にあります。
どちらも、Web に書き出したもの（`/games/deep-line/`）と一緒に配ります。

| 素材 | 使っているところ | 作者 | ライセンス | 出典 |
| --- | --- | --- | --- | --- |
| DotGothic16 | ゲームの字 | The DotGothic16 Project Authors | SIL OFL 1.1 | <https://github.com/fontworks-fonts/DotGothic16> |
| M PLUS Rounded 1c（使う字だけに絞ったもの） | タイトルの字 | The Rounded M+ Project Authors | SIL OFL 1.1 | <https://github.com/google/fonts/tree/main/ofl/mplusrounded1c> |
| GNU Unifont（キリル文字だけに絞ったもの） | ロシア語の字 | Roman Czyborra、Paul Hardy ほか | SIL OFL 1.1 | <https://unifoundry.com/unifont/> |
| Godot Engine 4.7 | Web に書き出したものに入る、ゲームを動かす部分 | Godot Engine contributors、Juan Linietsky、Ariel Manzur | MIT（中の部品は [COPYRIGHT.txt](https://github.com/godotengine/godot/blob/4.7.2-stable/COPYRIGHT.txt)） | <https://godotengine.org/license/> |

ドット絵（`art/`・`assets/sprites/`）は、Lua のスクリプトで描いた自作です。
