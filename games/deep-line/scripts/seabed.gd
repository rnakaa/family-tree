class_name Seabed
extends Node2D
## 海の底：場所ごとの深さの地面（ドットの柱で描く）・飾り（サンゴ・海藻・沈没船・噴き出し口…）。
## 地面は、いま見えている所だけを毎フレーム描く（view を main が渡す）。
## 横の位置：世界の x（px）＝ ORIGIN + 船からの距離（m）× PX。

const PX := 8.0
const ORIGIN := 150.0
const COLUMN := 2.0

## 噴き出し口の口（世界の px）。
var vents: Array[Vector2] = []
## 暗い所でも光って見えるもの：位置（世界の px）・色・大きさ（px）。
var lights: Array[Dictionary] = []
var view := Rect2(0, 0, 480, 270)
var clock := 0.0
var _front: Array[Node2D] = []


static func to_px(x_m: float) -> float:
	return ORIGIN + x_m * PX


static func to_m(x_px: float) -> float:
	return (x_px - ORIGIN) / PX


## 海の底の y（px）。
static func floor_y(x_px: float) -> float:
	return Game.floor_at(to_m(x_px)) * PX


func build(random: RandomNumberGenerator) -> void:
	z_index = -2
	for area in Game.areas:
		var x: float = float(area.from) + 4.0
		while x < float(area.to) - 4.0:
			_decorate(area.id, x, random)
			x += random.randf_range(5.0, 12.0) if area.id in ["reef", "kelp"] else random.randf_range(9.0, 20.0)
	# 1つだけの大きなもの：沈没船・クジラの骨。
	_put("wreck", 320.0, 0, 1.0)
	_put("bones", 520.0, 0, 1.0)
	_put("bones", 585.0, 0, 1.0, true)


func _decorate(area: String, x_m: float, random: RandomNumberGenerator) -> void:
	var roll := random.randf()
	match area:
		"harbor":
			if roll < 0.35:
				_put("seaweed", x_m, random.randi() % 4)
			elif roll < 0.55:
				_put("rock", x_m, 0)
			elif roll < 0.7:
				_put("starfish", x_m, 0)
			elif roll < 0.8:
				_put("anemone", x_m, random.randi() % 4)
		"reef":
			var props := ["coral-branch", "coral-fan", "coral-brain", "anemone", "coral-branch", "starfish"]
			_put(props[random.randi() % props.size()], x_m, random.randi() % 4)
			if roll < 0.3:
				_put("coral-brain", x_m + 2.0, 0)
		"kelp":
			# 海藻の森の木：背の高い海藻を重ねて、高くする。手前にも、影になった海藻を少し。
			var stack := random.randi_range(2, 5)
			for k in stack:
				_put("kelp", x_m, (random.randi() + k) % 4, 1.0, false, k * 60.0)
			if roll < 0.18:
				for k in random.randi_range(3, 6):
					var front := _put("kelp", x_m + 3.0, (random.randi() + k) % 4, 1.0, false, k * 60.0)
					front.z_index = 9
					front.modulate = Color(0.12, 0.2, 0.18, 0.85)
					_front.append(front)
			elif roll < 0.4:
				_put("rock", x_m, 0)
		"wreck":
			if roll < 0.35:
				_put("rock", x_m, 0)
			elif roll < 0.6:
				_put("anemone", x_m, random.randi() % 4)
			elif roll < 0.75:
				_put("seaweed", x_m, random.randi() % 4)
		"volcano":
			if roll < 0.35:
				_put("vent", x_m, random.randi() % 2)
				var mouth := Vector2(to_px(x_m), Game.floor_at(x_m) * PX - 26)
				vents.append(mouth)
				lights.append({"p": mouth, "color": Color(1.0, 0.45, 0.2), "r": 28.0})
			elif roll < 0.7:
				_put("rock", x_m, 0)
		"trench":
			if Game.floor_at(x_m) > 1500.0:
				if roll < 0.45:
					var plant := _put("glow-plant", x_m, random.randi() % 4)
					lights.append({"p": plant.position + Vector2(0, -8), "color": Color(0.3, 1.0, 0.9), "r": 22.0})
				elif roll < 0.6:
					_put("rock", x_m, 0)


## 飾りを1つ、海の底に置く（絵の下のふちを地面に合わせる）。lift は上へずらす量（px）。
func _put(name: String, x_m: float, frame: int, alpha := 1.0, flip := false, lift := 0.0) -> Node2D:
	var frames := Sheet.frames(name)
	var anim := String(frames.get_animation_names()[0])
	var node: Node2D
	if frames.get_frame_count(anim) > 1:
		var sprite := AnimatedSprite2D.new()
		sprite.sprite_frames = frames
		sprite.play(anim)
		sprite.frame = frame % frames.get_frame_count(anim)
		sprite.flip_h = flip
		node = sprite
	else:
		var still := Sprite2D.new()
		still.texture = frames.get_frame_texture(anim, 0)
		still.flip_h = flip
		node = still
	var size := frames.get_frame_texture(anim, 0).get_size()
	var x := to_px(x_m)
	node.position = Vector2(x, Game.floor_at(x_m) * PX - size.y / 2.0 + 2.0 - lift).round()
	node.modulate.a = alpha
	# 岩は、その場所の地面の色に。
	if name == "rock":
		node.modulate = Color(Game.area_at(x_m).ground).lightened(0.25)
	add_child(node)
	return node


func _process(dt: float) -> void:
	clock += dt
	queue_redraw()


func _draw() -> void:
	var x0 := floorf(view.position.x / COLUMN) * COLUMN - COLUMN
	var x1 := view.end.x + COLUMN
	var bottom := view.end.y + 4.0
	var x := x0
	while x <= x1:
		var fy := floor_y(x + COLUMN / 2.0)
		if fy < bottom:
			_column(x, fy, bottom)
		x += COLUMN
	_draw_vents()


## 地面の1本の柱：上のふちが明るく、下へ暗くなる。小石の点も。
func _column(x: float, fy: float, bottom: float) -> void:
	var area := Game.area_at(to_m(x))
	var ground := Color(area.ground)
	var top := maxf(fy, view.position.y - 2.0)
	if fy >= view.position.y - 4.0:
		draw_rect(Rect2(x, fy, COLUMN, 2), ground.lightened(0.35))
		draw_rect(Rect2(x, fy + 2, COLUMN, 2), ground.lightened(0.15))
	var mid_end := minf(bottom, fy + 22.0)
	if mid_end > top + 4.0:
		draw_rect(Rect2(x, maxf(top, fy + 4.0), COLUMN, mid_end - maxf(top, fy + 4.0)), ground)
	if bottom > fy + 22.0:
		var y := maxf(top, fy + 22.0)
		draw_rect(Rect2(x, y, COLUMN, bottom - y), ground.darkened(0.45))
	# 小石（決まった場所に）。
	var col := int(x / COLUMN)
	for k in 3:
		var h := _hash(col, k)
		if h < 0.35:
			var py := fy + 4.0 + _hash(col, k + 7) * 18.0
			if py > top and py < bottom:
				draw_rect(Rect2(x, floorf(py), COLUMN, 2), ground.darkened(0.25) if h < 0.2 else ground.lightened(0.1))


## 噴き出し口の熱い水：赤く光る口と、のぼっていくゆらめき。
func _draw_vents() -> void:
	for v in vents:
		if v.x < view.position.x - 40 or v.x > view.end.x + 40 or v.y < view.position.y - 200 or v.y > view.end.y + 40:
			continue
		draw_circle(v, 6.0, Color(1.0, 0.4, 0.15, 0.25 + 0.1 * sin(clock * 5.0 + v.x)))
		for i in 10:
			var t := fposmod(clock * 0.6 + i / 10.0 + v.x * 0.01, 1.0)
			var p := v + Vector2(sin(t * 9.0 + i) * (2.0 + t * 8.0), -t * 120.0)
			var r := 2.0 + t * 7.0
			draw_circle(p, r, Color(0.55, 0.45, 0.42, 0.35 * (1.0 - t)))


## 熱い水の中にいるか（噴き出し口の上、120 px まで）。
func in_vent(at: Vector2) -> bool:
	for v in vents:
		if absf(at.x - v.x) < 8.0 + (v.y - at.y) * 0.06 and at.y < v.y + 4.0 and at.y > v.y - 120.0:
			return true
	return false


static func _hash(a: int, b: int) -> float:
	var h := (a * 73856093) ^ (b * 19349663)
	return float(posmod(h, 1000)) / 1000.0
