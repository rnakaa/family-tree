class_name Spawner
extends RefCounted
## どこで・いつ、何が出るか（データ fish.json の depth・areas・time・weight・cond から決める）。
##
## ctx（いまの状況。Game.context() が作る）：
##   area（場所の id）・season（季節）・moon（月の満ち欠け）・dex（図鑑の種類の数）
##   spot（その場所の中の、とくべつな所：inside＝沈没船の中・vent＝熱い水の出口の近く。なければ空）
## ctx がないときは場所を見ず、特別な条件（cond）のあるものは出さない。

## その深さと時間帯（と状況）に出るものの一覧。
static func candidates(fish: Array, depth_m: float, time_of_day: String, ctx := {}) -> Array:
	var result: Array = []
	for entry in fish:
		var span: Array = entry.depth
		if depth_m < span[0] or depth_m > span[1]:
			continue
		var times: Array = entry.time
		if not ("any" in times or time_of_day in times):
			continue
		if ctx.has("area") and not (ctx.area in entry.get("areas", [ctx.area])):
			continue
		if not meets(entry, time_of_day, ctx):
			continue
		result.append(entry)
	return result


## 特別な条件（cond）を満たしているか。
static func meets(entry: Dictionary, time_of_day: String, ctx: Dictionary) -> bool:
	var cond: Dictionary = entry.get("cond", {})
	if cond.is_empty():
		return true
	if ctx.is_empty():
		return false
	if cond.has("season") and not (ctx.get("season", "") in cond.season):
		return false
	if cond.has("moon") and ctx.get("moon", "") != cond.moon:
		return false
	if cond.has("time") and not (time_of_day in cond.time):
		return false
	if cond.has("dex_min") and int(ctx.get("dex", 0)) < int(cond.dex_min):
		return false
	if cond.has("spot") and ctx.get("spot", "") != cond.spot:
		return false
	return true


## 重みで1つ選ぶ（なければ空の辞書）。
static func pick(fish: Array, depth_m: float, time_of_day: String, random: RandomNumberGenerator, ctx := {}) -> Dictionary:
	var list := candidates(fish, depth_m, time_of_day, ctx)
	var total := 0.0
	for entry in list:
		total += float(entry.weight)
	if total <= 0.0:
		return {}
	var roll := random.randf() * total
	for entry in list:
		roll -= float(entry.weight)
		if roll <= 0.0:
			return entry
	return list[-1]


## 大きさ（cm）を決める。小さめが多く、大きいのはまれ。
static func length_of(entry: Dictionary, random: RandomNumberGenerator) -> int:
	var span: Array = entry.length_cm
	var u := pow(random.randf(), 1.8)
	return int(round(lerpf(float(span[0]), float(span[1]), u)))
