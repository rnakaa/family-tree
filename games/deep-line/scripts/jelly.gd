class_name Jelly
extends Node2D
## クラゲ：ゆっくり上下にただよう。ルアーがふれると、しびれてはじき上げられる。

var sprite: AnimatedSprite2D
var _time := 0.0
var _base := Vector2.ZERO
var _drift := 0.0


func setup(random: RandomNumberGenerator) -> void:
	sprite = AnimatedSprite2D.new()
	sprite.sprite_frames = Sheet.frames("jellyfish")
	sprite.play("drift")
	sprite.frame = random.randi() % 4
	add_child(sprite)
	_drift = random.randf_range(-6.0, 6.0)
	_time = random.randf() * 10.0


func _ready() -> void:
	_base = position


func update(dt: float) -> void:
	_time += dt
	position = _base + Vector2(sin(_time * 0.4) * 12.0 + _drift * _time * 0.1, sin(_time * 1.1) * 6.0)


func touches(point: Vector2) -> bool:
	return position.distance_to(point) < 8.0
