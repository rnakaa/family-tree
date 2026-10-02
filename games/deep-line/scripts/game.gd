extends Node
## ゲーム全体で使うもの：データ（魚・ゾーン・道具・言葉）、持ち物と記録（コイン・道具の段階・図鑑）、言語。
## 記録は端末に保存する（user://save.json）。ひろばとつなぐとき（#61 の 8）は、ここをサーバーに替える。

signal changed

const SAVE_PATH := "user://save.json"
const LANGS := ["ja", "en", "ru"]

var fish: Array = []
var fish_by_id := {}
var zones: Array = []
var upgrades := {}
var texts := {}
var lang := "ja"

## 記録。
var coins := 0
var levels := {"reel": 0, "rod": 0, "line": 0}
## 図鑑：id → {count, best_cm}。
var dex := {}
var best_depth := 0


func _ready() -> void:
	fish = _json("res://data/fish.json")
	for entry in fish:
		fish_by_id[entry.id] = entry
	zones = _json("res://data/zones.json")
	upgrades = _json("res://data/upgrades.json")
	texts = _json("res://data/i18n.json")
	lang = _pick_lang()
	load_save()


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
	var file := FileAccess.open(SAVE_PATH, FileAccess.WRITE)
	if file == null:
		return
	file.store_string(JSON.stringify({
		"version": 1,
		"coins": coins,
		"levels": levels,
		"dex": dex,
		"best_depth": best_depth,
	}))


func load_save() -> void:
	if not FileAccess.file_exists(SAVE_PATH):
		return
	var file := FileAccess.open(SAVE_PATH, FileAccess.READ)
	var data: Variant = JSON.parse_string(file.get_as_text())
	if not data is Dictionary:
		return
	coins = int(data.get("coins", 0))
	for kind in levels:
		var max_level: int = upgrades[kind].levels.size() - 1
		levels[kind] = clampi(int(data.get("levels", {}).get(kind, 0)), 0, max_level)
	dex = {}
	for id in data.get("dex", {}):
		if fish_by_id.has(id):
			var entry: Dictionary = data.dex[id]
			dex[id] = {"count": int(entry.get("count", 1)), "best_cm": int(entry.get("best_cm", 0))}
	best_depth = int(data.get("best_depth", 0))


## はじめから（テストと、開発用）。
func reset() -> void:
	coins = 0
	levels = {"reel": 0, "rod": 0, "line": 0}
	dex = {}
	best_depth = 0
	changed.emit()
