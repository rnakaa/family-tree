extends Node
## ゲーム全体で使うもの：データ（魚・ゾーン・道具・言葉）、持ち物と記録（コイン・道具の段階・図鑑）、言語。
## 記録は端末に保存する（user://save.json）。ひろばとつなぐとき（#61 の 8）は、ここをサーバーに替える。

signal changed

const SAVE_PATH := "user://save.json"
## 道具を全部持つアカウントの記録（ひろばが ?gear=max で開いたとき）。ふだんの記録とは分けて、こわさない。
const FULL_GEAR_SAVE_PATH := "user://save-full-gear.json"
const LANGS := ["ja", "en", "ru"]
## 海底火山の山の真ん中（船からの距離 m）。
const VOLCANO_X := -330.0

var fish: Array = []
var fish_by_id := {}
var zones: Array = []
## 横の場所（エリア）。西から東の順。from・to は船からの横の距離（m、東がプラス）。
var areas: Array = []
var area_by_id := {}
var upgrades := {}
var texts := {}
var lang := "ja"
## 遊び方：fishing（1人で釣り）か subdive（潜水艇、2人）。URL の ?mode= か、--mode= で決まる。
var mode := "fishing"

## 記録。
var coins := 0
## 道具の段階。sub_ ではじまるものは潜水艇モードの強化（船体・装甲・酸素タンク・エンジン・網）。
var levels := {"reel": 0, "rod": 0, "line": 0, "chart": 0, "sub_hull": 0, "sub_armor": 0, "sub_tank": 0, "sub_engine": 0, "sub_net": 0}
## 図鑑：id → {count, best_cm}。
var dex := {}
var best_depth := 0
## 行ったことのある場所（id → true）。
var seen_areas := {"harbor": true}
## 開発用：月（1〜12）と月の満ち欠け（new・full など）を決めて試す。
var force_month := 0
var force_moon := ""
## 記録を書かない（テストと、開発用に道具の段階を決めて試すとき。本物の記録をこわさないように）。
var no_save := false
## 道具を全部、いちばん上の段階にする（ひろばで、そう決めたアカウント。URL の ?gear=max）。
var full_gear := false
var save_path := SAVE_PATH



func _ready() -> void:
	fish = _json("res://data/fish.json")
	for entry in fish:
		fish_by_id[entry.id] = entry
	zones = _json("res://data/zones.json")
	areas = _json("res://data/areas.json")
	for area in areas:
		area_by_id[area.id] = area
	upgrades = _json("res://data/upgrades.json")
	texts = _json("res://data/i18n.json")
	lang = _pick_lang()
	mode = _pick_mode()
	full_gear = _pick_full_gear()
	if full_gear:
		save_path = FULL_GEAR_SAVE_PATH
	load_save()
	if full_gear:
		for kind in levels:
			levels[kind] = upgrades[kind].levels.size() - 1
	# ↓（S）：速く沈む。
	if not InputMap.has_action("sink"):
		InputMap.add_action("sink")
		for code in [KEY_DOWN, KEY_S]:
			var key := InputEventKey.new()
			key.physical_keycode = code
			InputMap.action_add_event("sink", key)


func _json(path: String) -> Variant:
	var file := FileAccess.open(path, FileAccess.READ)
	assert(file != null, "読めません: " + path)
	return JSON.parse_string(file.get_as_text())


func _pick_lang() -> String:
	# ?lang=en のように URL で決められる（ひろばから開くとき）。なければ端末の言語。
	if OS.has_feature("web"):
		var query: Variant = JavaScriptBridge.eval("new URLSearchParams(location.search).get('lang')", true)
		if query is String and query in LANGS:
			return query
	for arg in OS.get_cmdline_user_args():
		if arg.begins_with("--lang="):
			var value := arg.substr(7)
			if value in LANGS:
				return value
	# ひろばと同じく、指定がなければ日本語。
	return "ja"


func _pick_mode() -> String:
	if OS.has_feature("web"):
		var query: Variant = JavaScriptBridge.eval("new URLSearchParams(location.search).get('mode')", true)
		if query == "subdive":
			return "subdive"
	for arg in OS.get_cmdline_user_args():
		if arg == "--mode=subdive":
			return "subdive"
	return "fishing"


func _pick_full_gear() -> bool:
	if OS.has_feature("web"):
		var query: Variant = JavaScriptBridge.eval("new URLSearchParams(location.search).get('gear')", true)
		return query == "max"
	return "--gear=max" in OS.get_cmdline_user_args()


## 画面の言葉。{n} などは args で埋める。
func t(key: String, args := {}) -> String:
	var entry: Dictionary = texts.get(key, {})
	var text: String = entry.get(lang, entry.get("en", key))
	for name in args:
		text = text.replace("{%s}" % name, str(args[name]))
	return text


## 3つの言語を持つ文（データの name・dex など）。
func pick(text: Dictionary) -> String:
	return text.get(lang, text.get("en", ""))


## 道具のいまの値（リールなら、とどく深さ）。
func stat(kind: String) -> float:
	var list: Array = upgrades[kind].levels
	return float(list[levels[kind]])


## 次の段階の値段（もう上がなければ -1）。
func next_price(kind: String) -> int:
	var prices: Array = upgrades[kind].prices
	var next: int = levels[kind] + 1
	return int(prices[next]) if next < prices.size() else -1


func buy(kind: String) -> bool:
	var price := next_price(kind)
	if price < 0 or coins < price:
		return false
	coins -= price
	levels[kind] += 1
	save()
	changed.emit()
	return true


## 釣れた（拾った）ものを記録する。初めてなら true。
func record_catch(id: String, length_cm: int) -> bool:
	var first := not dex.has(id)
	var entry: Dictionary = dex.get(id, {"count": 0, "best_cm": 0})
	entry.count += 1
	entry.best_cm = max(entry.best_cm, length_cm)
	dex[id] = entry
	var price := sell_price(id, length_cm)
	coins += price
	save()
	changed.emit()
	return first


## 売り値：大きいほど少し高い（その種類の大きさの幅の中で、最大で1.5倍）。
func sell_price(id: String, length_cm: int) -> int:
	var entry: Dictionary = fish_by_id[id]
	var span: Array = entry.length_cm
	var ratio := 0.0
	if span[1] > span[0]:
		ratio = clampf(float(length_cm - span[0]) / float(span[1] - span[0]), 0.0, 1.0)
	return int(round(float(entry.price) * (1.0 + ratio * 0.5)))


func reach(depth_m: float) -> void:
	if int(depth_m) > best_depth:
		best_depth = int(depth_m)
		save()


## その深さのゾーン。
func zone_at(depth_m: float) -> Dictionary:
	for zone in zones:
		if depth_m < zone.to:
			return zone
	return zones[-1]


## 横の距離（m）の場所。端より外は、いちばん端の場所。
func area_at(x_m: float) -> Dictionary:
	for area in areas:
		if x_m < float(area.to):
			return area
	return areas[-1]


## 西の端と東の端（m）。この外は大きな岩山で行けない。
func world_ends() -> Vector2:
	return Vector2(float(areas[0].from), float(areas[-1].to))


## 海の底の深さ（m）。場所の境目はなめらかにつなぎ、少しでこぼこにする。端の外は 0（岩山）。
func floor_at(x_m: float) -> float:
	var ends := world_ends()
	if x_m <= ends.x + 3.0 or x_m >= ends.y - 3.0:
		return 0.0
	var area := area_at(x_m)
	var base := float(area.floor)
	var i: int = areas.find(area)
	# となりの場所へ、境目のまわり（12 m）で、だんだん深さを変える。
	var edge := 12.0
	if i > 0 and x_m - float(area.from) < edge:
		var other := float(areas[i - 1].floor)
		var u := (x_m - float(area.from) + edge) / (edge * 2.0)
		base = lerpf(other, base, smoothstep(0.0, 1.0, u))
	elif i < areas.size() - 1 and float(area.to) - x_m < edge:
		var other := float(areas[i + 1].floor)
		var u := (x_m - float(area.to) + edge) / (edge * 2.0)
		base = lerpf(base, other, smoothstep(0.0, 1.0, u))
	# 海底火山の山（火口がある）。
	if area.id == "volcano":
		base -= volcano_cone(x_m)
	# 端の岩山へ、せり上がる。
	var to_end := minf(x_m - ends.x, ends.y - x_m)
	if to_end < 25.0:
		base *= smoothstep(3.0, 25.0, to_end)
	var bump := minf(2.5, base * 0.045) * (sin(x_m * 0.07) + 0.4 * sin(x_m * 0.21 + 1.0) + 0.15 * sin(x_m * 0.8))
	# 火口の溶岩の池は、たいら。
	if area.id == "volcano":
		bump *= smoothstep(7.0, 10.0, absf(x_m - VOLCANO_X))
	return maxf(0.0, base + bump)


## 海底火山の山の高さ（m）：真ん中（VOLCANO_X）がいちばん高い円すいで、てっぺんに火口のくぼみがある。
func volcano_cone(x_m: float) -> float:
	var d := absf(x_m - VOLCANO_X)
	if d >= 80.0:
		return 0.0
	var h := 120.0 * pow(1.0 - smoothstep(12.0, 80.0, d), 1.15)
	h -= 22.0 * (1.0 - smoothstep(7.0, 12.0, d))
	h += (sin(x_m * 0.9) * 1.5 + sin(x_m * 0.37) * 2.5) * (1.0 - d / 80.0) * smoothstep(8.0, 11.0, d)
	return maxf(0.0, h)


## 船で行けるか（海図の段階で決まる）。
func area_open(area: Dictionary) -> bool:
	return levels.chart >= int(area.chart)


## 船を止める所（その場所の真ん中、m）。港は 0。
func spot_of(area: Dictionary) -> float:
	if area.id == "harbor":
		return 0.0
	return (float(area.from) + float(area.to)) / 2.0


## 季節（spring・summer・autumn・winter）。端末の日付の月で決める。
func season() -> String:
	var month: int = force_month if force_month > 0 else Time.get_datetime_dict_from_system().month
	if month >= 3 and month <= 5:
		return "spring"
	if month >= 6 and month <= 8:
		return "summer"
	if month >= 9 and month <= 11:
		return "autumn"
	return "winter"


## 月の満ち欠け（new・waxing・full・waning）。2000年1月6日の新月から、29.53日ごとにくり返す。
func moon() -> String:
	if force_moon != "":
		return force_moon
	var days := Time.get_unix_time_from_system() / 86400.0 - 10962.76
	var age := fposmod(days, 29.530588853) / 29.530588853
	if age < 0.05 or age > 0.95:
		return "new"
	if absf(age - 0.5) < 0.05:
		return "full"
	return "waxing" if age < 0.5 else "waning"


## 何かが出るかを決めるための、いまの状況。
func context(area_id: String, time_of_day: String, spot := "") -> Dictionary:
	return {"area": area_id, "time": time_of_day, "season": season(), "moon": moon(), "dex": dex.size(), "spot": spot}


## 釣るのではなく拾うもの（金属片・長靴・宝箱など）。食いつかず、ふれると上がってくる。
func is_item(entry: Dictionary) -> bool:
	return entry.kind in ["relic", "junk", "treasure"]


## 特別な条件（季節・月・時間帯・図鑑の数・沈没船の中や熱い水の出口）の説明。条件がなければ空。
func cond_text(entry: Dictionary) -> String:
	var cond: Dictionary = entry.get("cond", {})
	if cond.is_empty():
		return ""
	var parts: Array[String] = []
	if cond.has("season"):
		parts.append(t("cond_season", {"s": "・".join(cond.season.map(func(s): return t("season_" + s)))}))
	if cond.has("moon"):
		parts.append(t("cond_moon_" + cond.moon))
	if cond.has("time"):
		parts.append(t("cond_time", {"t": "・".join(cond.time.map(func(x): return t("time_" + x)))}))
	if cond.has("dex_min"):
		parts.append(t("cond_dex", {"n": int(cond.dex_min)}))
	if cond.has("spot"):
		parts.append(t("cond_spot_" + cond.spot))
	return t("cond_label") + " ／ ".join(parts)


## 出る場所と深さの説明（図鑑のヒント）。
func where_text(entry: Dictionary) -> String:
	var names: Array = entry.areas.map(func(id): return pick(area_by_id[id].name))
	return t("where", {"areas": "・".join(names), "from": int(entry.depth[0]), "to": int(entry.depth[1])})


## いまの時間帯（端末の時計）：朝 5〜9、昼 9〜16、夕方 16〜19、夜。
func time_of_day() -> String:
	var hour: int = Time.get_datetime_dict_from_system().hour
	if hour >= 5 and hour < 9:
		return "morning"
	if hour >= 9 and hour < 16:
		return "day"
	if hour >= 16 and hour < 19:
		return "evening"
	return "night"


func save() -> void:
	if no_save:
		return
	var file := FileAccess.open(save_path, FileAccess.WRITE)
	if file == null:
		return
	file.store_string(JSON.stringify({
		"version": 1,
		"coins": coins,
		"levels": levels,
		"dex": dex,
		"best_depth": best_depth,
		"seen_areas": seen_areas.keys(),
	}))


func load_save() -> void:
	if not FileAccess.file_exists(save_path):
		return
	var file := FileAccess.open(save_path, FileAccess.READ)
	var data: Variant = JSON.parse_string(file.get_as_text())
	if not data is Dictionary:
		return
	coins = int(data.get("coins", 0))
	# 古い記録には潜水艇の強化がない（0 のまま）。
	for kind in levels:
		var max_level: int = upgrades[kind].levels.size() - 1
		levels[kind] = clampi(int(data.get("levels", {}).get(kind, 0)), 0, max_level)
	dex = {}
	for id in data.get("dex", {}):
		if fish_by_id.has(id):
			var entry: Dictionary = data.dex[id]
			dex[id] = {"count": int(entry.get("count", 1)), "best_cm": int(entry.get("best_cm", 0))}
	best_depth = int(data.get("best_depth", 0))
	seen_areas = {"harbor": true}
	for id in data.get("seen_areas", []):
		if area_by_id.has(id):
			seen_areas[id] = true


## はじめから（テストと、開発用）。
func reset() -> void:
	coins = 0
	levels = {"reel": 0, "rod": 0, "line": 0, "chart": 0, "sub_hull": 0, "sub_armor": 0, "sub_tank": 0, "sub_engine": 0, "sub_net": 0}
	dex = {}
	best_depth = 0
	seen_areas = {"harbor": true}
	changed.emit()


## 初めて来た場所なら記録して true。
func see_area(id: String) -> bool:
	if seen_areas.has(id):
		return false
	seen_areas[id] = true
	save()
	return true
