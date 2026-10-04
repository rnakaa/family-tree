class_name ShowcaseFX
extends Control
## Soft exhibition light sits behind crisp sprites and text, never on top of them.
var celebration := false
var elapsed := 0.0
static var _glow: GradientTexture2D

func _init() -> void:
	mouse_filter = Control.MOUSE_FILTER_IGNORE

static func glow_texture() -> GradientTexture2D:
	if _glow == null:
		_glow = GradientTexture2D.new()
		_glow.width = 64
		_glow.height = 64
		_glow.fill = GradientTexture2D.FILL_RADIAL
		_glow.fill_from = Vector2(0.5, 0.5)
		_glow.fill_to = Vector2(1.0, 0.5)
		var gradient := Gradient.new()
		gradient.set_color(0, Color.WHITE)
		gradient.set_color(1, Color(1, 1, 1, 0))
		gradient.add_point(0.35, Color(1, 1, 1, 0.35))
		_glow.gradient = gradient
	return _glow

func _process(dt: float) -> void:
	elapsed += dt
	queue_redraw()

func _draw() -> void:
	var center := size * Vector2(0.5, 0.45)
	var r := minf(size.x * 0.45, size.y * 0.58)
	var light := Rect2(center - Vector2(r, r * 0.7), Vector2(r * 2, r * 1.4))
	draw_texture_rect(glow_texture(), light, false, Color(0.30, 0.88, 0.82, 0.28))
	draw_texture_rect(glow_texture(), light.grow(8), false, Color(1, 0.80, 0.35, 0.18 if celebration else 0.08))
	# A small water pedestal gives the floating fish a sense of weight and scale.
	var base := center + Vector2(0, r * 0.65)
	draw_set_transform(base, 0, Vector2(1, 0.23))
	draw_circle(Vector2.ZERO, r * 0.68, Color(0.14, 0.60, 0.65, 0.08))
	for i in 3:
		var phase := fposmod(elapsed * 0.3 + i / 3.0, 1.0)
		draw_arc(Vector2.ZERO, r * (0.4 + phase * 0.6), 0, TAU, 48, Color(0.12, 0.58, 0.65, 0.16 * (1 - phase)), 1.0, true)
	draw_set_transform(Vector2.ZERO)
	for i in (24 if celebration else 10):
		var a := i * 2.39996 + elapsed * 0.08
		var radius := r * (0.50 + (i % 5) * 0.11)
		var p := center + Vector2(cos(a) * radius, sin(a) * radius * 0.58)
		var pulse := maxf(0, sin(elapsed * 2 + i * 1.7))
		var c := Color(Widgets.CORAL if i % 3 == 0 else Widgets.SEA_BLUE, pulse * 0.45)
		var s := (1.2 + i % 3 * 0.4) * pulse
		draw_line(p - Vector2(s, 0), p + Vector2(s, 0), c, 0.8, true)
		draw_line(p - Vector2(0, s * 1.8), p + Vector2(0, s * 1.8), c, 0.8, true)
