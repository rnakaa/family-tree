class_name ReelModel
extends RefCounted
## 引き上げる（やりとり）の決まり。画面とは別にして、テストで確かめられるようにしてある。
##
## - 押しているあいだ巻く：魚との距離が縮むが、糸の張り（tension）が上がる
## - はなすと張りが下がるが、魚が糸を引き出す
## - 張りが 1 を超えたまま break_time を過ぎると、糸が切れる（ライン）
## - 張りがほとんどない（たるみ）まま slack_time を過ぎると、針が外れて逃げる
## - 張っているあいだ、魚の力（stamina）が減っていき、弱るほど引きが弱くなる
## - ロッドは急な引きを吸い（張りが上がりにくい）、ラインは切れるまでの時間をのばす
## - ロッドが吸いきれない引き（引きの強さ ÷ ロッド が 1 を超える）は、ゆるめても張りが残る
## - 深い所（150 m より下）で掛けたときは、巻く速さも引き出される速さも、深さに合わせて速くする
##   （2000 m から 14 m/秒で巻いていては、終わらないので）
## - 合わせ（タイミングの輪）：魚には「合わせる回数」がある。合わせきるまでは、巻いても一定より近くには
##   寄せられない（魚がふんばる）。輪で合わせると、ぐっと引き上げ、魚の力も大きく減る。外すと糸を出される。
##   難しい魚ほど回数が多く、輪の当たり（バームクーヘン）が細く、針が速い。ロッドがいいほど当たりは太い。

enum Result { PLAYING, CAUGHT, BROKE, ESCAPED, LINE_OUT }

const SLACK := 0.1
const DANGER := 1.0

var distance := 0.0
var max_line := 40.0
var tension := 0.3
var stamina := 1.0
var result := Result.PLAYING

var pull := 0.5
var stamina_seconds := 4.0
var pattern := "steady"
var rod := 1.0
var line := 1.0
## 距離の変わる速さの倍率（深いほど大きい）。
var pace := 1.0
## 合わせる回数と、残り。
var hits_needed := 1
var hits_left := 1
var start_distance := 0.0

var _over_time := 0.0
var _slack_timer := 0.0
var _burst := 0.0
var _burst_cooldown := 1.5
var _time := 0.0
var _random: RandomNumberGenerator


func _init(fish: Dictionary, start_depth: float, gear: Dictionary, random := RandomNumberGenerator.new()) -> void:
	distance = start_depth
	max_line = gear.get("reel", 40.0)
	rod = gear.get("rod", 1.0)
	line = gear.get("line", 1.0)
	pull = fish.get("pull", 0.5)
	stamina_seconds = maxf(0.5, fish.get("stamina", 4.0))
	pattern = fish.get("pattern", "steady")
	pace = maxf(1.0, start_depth / 150.0)
	start_distance = start_depth
	hits_needed = int(fish.get("hits", hits_for(fish)))
	hits_left = hits_needed
	_random = random


## 合わせる回数：引きが強く、力の長い魚ほど多い（小さな魚は1回、シロナガスクジラは8回）。
static func hits_for(fish: Dictionary) -> int:
	return clampi(1 + int(floor(float(fish.get("pull", 0.5)) * 2.0 + float(fish.get("stamina", 4.0)) / 12.0)), 1, 8)


## 合わせきるまで、これより近くには寄せられない距離。
func hold_distance() -> float:
	return start_distance * float(hits_left) / float(hits_needed + 1)


## 輪の当たり（バームクーヘン）の大きさ（度）。難しい魚ほど細く、ロッドがいいほど太い。
func ring_arc() -> float:
	return clampf((110.0 - 34.0 * pull) * sqrt(rod), 16.0, 130.0)


## 針が回る速さ（1秒に何周）。
func ring_speed() -> float:
	return 0.55 + 0.3 * pull


## 合わせた結果：quality は 0（外れ）・1（当たり）・2（真ん中＝パーフェクト）。
func strike(quality: int) -> void:
	if result != Result.PLAYING:
		return
	var chunk := start_distance / float(hits_needed + 1)
	if quality > 0:
		hits_left = maxi(0, hits_left - 1)
		distance = maxf(0.0, distance - chunk * (1.4 if quality == 2 else 1.0))
		stamina = maxf(0.0, stamina - (0.6 if quality == 2 else 0.4) / float(hits_needed))
		tension = 0.5
		_burst = 0.0
		if distance <= 0.0 and hits_left == 0:
			result = Result.CAUGHT
	else:
		distance += chunk * 0.4
		tension = minf(1.25, tension + 0.45)
		stamina = minf(1.0, stamina + 0.1)
		_burst = 1.0
		if distance > max_line:
			result = Result.LINE_OUT


## いまの引きの強さ（0〜1.5 くらい）。暴れ方で形が変わり、弱るほど小さくなる。
func force() -> float:
	var base := pull * (0.35 + 0.65 * stamina)
	match pattern:
		"steady":
			base *= 0.9 + 0.1 * sin(_time * 2.0)
		"dart":
			base *= 1.0 + 0.6 * _burst
		"dive":
			base *= 0.85 + 0.75 * _burst
		"thrash":
			base *= 0.8 + 0.45 * absf(sin(_time * 9.0))
		_:
			base *= 0.5
	return base


## 暴れている最中か（画面で、魚を大きく動かす）。
func bursting() -> bool:
	return _burst > 0.3


func break_time() -> float:
	return 0.45 * line


func step(dt: float, reeling: bool) -> Result:
	if result != Result.PLAYING:
		return result
	_time += dt
	_update_burst(dt)
	var f := force()
	# 張りは、目指す値へ近づいていく。巻くと、引きの強さのぶん高くなる。ロッドが急な変化を吸う。
	# ロッドが吸いきれないほど強い引き（大物）は、ゆるめても糸が張ったまま（弱いラインは切れる）。
	var over := maxf(0.0, f / rod - 0.6) * 1.2
	var target := (0.3 + 0.95 * f) / rod if reeling else 0.12 * f + over
	var rate := 3.2 / rod
	tension = move_toward(tension, target, rate * dt)
	if reeling:
		distance -= (14.0 - 9.0 * minf(f, 1.2)) * pace * dt
	else:
		distance += 8.0 * f * pace * dt
	# 張っているあいだ、魚は弱っていく。
	if tension > 0.35:
		stamina = maxf(0.0, stamina - dt / stamina_seconds * (0.6 + tension))
	_over_time = _over_time + dt if tension > DANGER else maxf(0.0, _over_time - dt * 2.0)
	_slack_timer = _slack_timer + dt if tension < SLACK else 0.0
	# 合わせきるまでは、魚がふんばって寄ってこない。
	if hits_left > 0:
		distance = maxf(distance, hold_distance())
	if distance <= 0.0:
		distance = 0.0
		result = Result.CAUGHT
	elif _over_time > break_time():
		result = Result.BROKE
	elif _slack_timer > 1.6:
		result = Result.ESCAPED
	elif distance > max_line:
		result = Result.LINE_OUT
	return result


func _update_burst(dt: float) -> void:
	if _burst > 0.0:
		_burst = maxf(0.0, _burst - dt * (2.5 if pattern == "dart" else 0.9))
		return
	_burst_cooldown -= dt
	if _burst_cooldown <= 0.0:
		_burst = 1.0
		_burst_cooldown = _random.randf_range(1.2, 3.0) + (1.0 - stamina)
