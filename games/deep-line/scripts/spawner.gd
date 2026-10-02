class_name Spawner
extends RefCounted
## どの深さ・時間帯に、何が出るか（データ fish.json の depth・time・weight から決める）。

## その深さと時間帯に出るものの一覧。
static func candidates(fish: Array, depth_m: float, time_of_day: String) -> Array:
	var result: Array = []
	for entry in fish:
		var span: Array = entry.depth
		if depth_m < span[0] or depth_m > span[1]:
			continue
		var times: Array = entry.time
		if not ("any" in times or time_of_day in times):
			continue
		result.append(entry)
	return result


## 重みで1つ選ぶ（なければ空の辞書）。
static func pick(fish: Array, depth_m: float, time_of_day: String, random: RandomNumberGenerator) -> Dictionary:
	var list := candidates(fish, depth_m, time_of_day)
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
