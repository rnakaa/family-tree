class_name FishActor
extends Node2D
## 海の中を泳ぐ魚と生きもの（と、拾うもの：沈んでいく金属片や、底に落ちている宝箱など）。
## 魚はルアーに気づくと寄ってきて、食いつく。拾うものは、ルアーがふれると上がってくる。

signal bit(actor: FishActor)

enum State { WANDER, APPROACH, BITE, FLEE, HOOKED }

const PX_PER_M := 8.0

var data: Dictionary
var length_cm := 0
var state := State.WANDER
var dir := 1.0
var speed := 20.0
var sprite: AnimatedSprite2D
var _base_y := 0.0
var _time := 0.0
var _bite_timer := 0.0
var _interest := 0.0
var _random: RandomNumberGenerator
## 海の底の y（px）。これより下へは行かない。
var floor_y := 1.0e9
## 沈没船の部屋の中にいるもの：その部屋（世界の px）の中だけを泳ぐ。
var room := Rect2()
## 金色の、めずらしい1匹（売り値が3倍）。
var golden := false


func setup(entry: Dictionary, length: int, random: RandomNumberGenerator) -> void:
	data = entry
	length_cm = length
	_random = random
	speed = float(entry.speed) * random.randf_range(0.8, 1.2)
	dir = 1.0 if random.randf() < 0.5 else -1.0
	sprite = AnimatedSprite2D.new()
	sprite.sprite_frames = Sheet.frames(entry.id)
	var anim := String(sprite.sprite_frames.get_animation_names()[0]) if is_relic() else "swim"
	sprite.play(anim)
	sprite.frame = random.randi() % sprite.sprite_frames.get_frame_count(anim)
	add_child(sprite)
	_face()
	# 気づきやすさ：ルアーを見つける広さ（大物ほど用心深い）。
	_interest = random.randf_range(0.6, 1.0)


func _ready() -> void:
	_base_y = position.y


## 拾うもの（金属片・長靴・宝箱…）か。
func is_relic() -> bool:
	return Game.is_item(data)


## 海の底に落ちているもの（沈まず、動かない）。
func rests() -> bool:
	return data.get("rest", "") == "floor"


## ルアーに気づく広さ（ピクセル）。
func sense_radius() -> float:
	if is_relic():
		return 12.0
	var reach: float = {"small": 46.0, "medium": 52.0, "large": 64.0, "huge": 90.0}.get(data.size, 46.0)
	return reach * _interest


func _face() -> void:
	if sprite:
		sprite.flip_h = dir < 0.0


func update(dt: float, lure: Vector2, lure_active: bool, bounds: Rect2) -> void:
	_time += dt
	match state:
		State.WANDER:
			if is_relic():
				# ゆっくり沈み、すこしゆらぐ（底に落ちているものは動かない）。
				if not rests():
					position.y = minf(floor_y - 4.0, position.y + 3.0 * dt)
					position.x += sin(_time * 0.8) * 4.0 * dt
			else:
				position.x += dir * speed * dt
				position.y = minf(floor_y - _half_height(), _base_y + sin(_time * 1.3 + _interest * 6.0) * 3.0)
				var area := bounds.grow(40.0) if not room.has_area() else room.grow(-6.0)
				if (position.x < area.position.x and dir < 0.0) or (position.x > area.end.x and dir > 0.0):
					dir = -dir
					_face()
				if room.has_area():
					position.y = clampf(position.y, room.position.y + 4.0, room.end.y - _half_height())
			if lure_active and position.distance_to(lure) < sense_radius():
				state = State.APPROACH
		State.APPROACH:
			if not lure_active:
				state = State.WANDER
				return
			var target := lure + Vector2(-dir * _mouth_offset(), 0.0)
			var to := target - position
			if is_relic():
				if position.distance_to(lure) < 8.0:
					state = State.BITE
					bit.emit(self)
				return
			if absf(to.x) > 2.0:
				dir = signf(lure.x - position.x)
				_face()
			# 気づいたら一気に寄る（沈んでいくルアーにも追いつけるように）。
			position += to.limit_length((speed * 2.0 + 55.0) * dt)
			if to.length() < 2.5:
				state = State.BITE
				_bite_timer = 0.0
				sprite.play("bite")
				bit.emit(self)
			elif position.distance_to(lure) > sense_radius() * 1.8:
				state = State.WANDER
				_base_y = position.y
		State.BITE:
			_bite_timer += dt
			position = lure + Vector2(-dir * _mouth_offset(), 0.0)
		State.FLEE:
			position.x += dir * speed * 3.0 * dt
			position.y -= 4.0 * dt
			if absf(position.x - lure.x) > bounds.size.x:
				queue_free()
		State.HOOKED:
			pass


func _half_height() -> float:
	return sprite.sprite_frames.get_frame_texture(sprite.animation, 0).get_height() * 0.35


## 魚の口から体の真ん中までの長さ（ルアーを口にくわえて見えるように）。
func _mouth_offset() -> float:
	if is_relic():
		return 0.0
	return sprite.sprite_frames.get_frame_texture("swim", 0).get_width() * 0.42


func flee(away_from: Vector2) -> void:
	state = State.FLEE
	dir = signf(position.x - away_from.x) if position.x != away_from.x else 1.0
	_face()
	if not is_relic():
		sprite.play("swim")
		sprite.speed_scale = 2.5


func hook() -> void:
	state = State.HOOKED
	if not is_relic():
		sprite.play("struggle")


## やりとり中の見た目（暴れているときは、左右に大きく動く）。
func fight_pose(lure: Vector2, bursting: bool, dt: float) -> void:
	_time += dt
	if is_relic():
		position = lure
		return
	var sway := sin(_time * (9.0 if bursting else 4.0)) * (14.0 if bursting else 5.0)
	var want := lure + Vector2(sway - dir * _mouth_offset(), 6.0)
	position = position.lerp(want, minf(1.0, dt * 8.0))
	var new_dir := 1.0 if sway > 0.0 else -1.0
	if bursting and new_dir != dir:
		dir = new_dir
		_face()
	sprite.speed_scale = 1.8 if bursting else 1.0
