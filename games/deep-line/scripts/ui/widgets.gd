class_name Widgets
## 画面の部品：窓（Win）・えらぶ項目（Item）・丸いボタン（Round）・ゲージ。RPG の窓のように、
## 紺の半透明に白いふち、内側に細い線、四すみに金の飾り。開くときは、たてに広がる。
## 絵は 480×270 のドットの単位で描くが、画面は整数倍に拡大して描くので、線と丸はなめらか。

const INK := Color("#050f1b")
const FILL_TOP := Color("#13343f")
const FILL_BOTTOM := Color("#081923")
const EDGE := Color("#88b9bb")
const INNER := Color("#4a858e")
const GOLD := Color("#efcf8b")
const GOLD_DARK := Color("#997342")
const TEXT := Color("#e5f2ee")
const SUB := Color("#8aafb7")
const RED := Color("#ff5a4a")
const GREEN := Color("#6fe0a8")
const TEAL := Color("#73dfd1")
const SLACK := Color("#6a7590")

const PAPER := Color("#fff9e9")
const BLUE_INK := Color("#17465a")
const CORAL := Color("#dd653c")
const SEA_BLUE := Color("#14788b")

## Bright harbour panels are scoped; underwater instruments keep their dark palette.
static func brighten(node: Node) -> void:
	if node is Win:
		node.bright = true
		node.queue_redraw()
	if node is Bar:
		node.bright = true
	if node is Item:
		node.bright = true
		node.selected = node.selected
	if node is Label:
		var old: Color = node.get_theme_color("font_color")
		node.add_theme_color_override("font_color", CORAL if old in [GOLD, CORAL] else (Color("#c24235") if old in [RED, Color("#c24235")] else (SEA_BLUE if old in [TEAL, GREEN, SEA_BLUE] else BLUE_INK)))
		node.add_theme_constant_override("shadow_offset_x", 0)
		node.add_theme_constant_override("shadow_offset_y", 0)
	for child in node.get_children():
		brighten(child)

static func draw_paper(item: CanvasItem, rect: Rect2) -> void:
	item.draw_style_box(rounded(rect, 7, Color(0.10, 0.35, 0.43, 0.16)), Rect2(rect.position + Vector2(0, 3), rect.size))
	item.draw_style_box(rounded(rect, 7, PAPER, 1, Color("#b2d9cf")), rect)
	item.draw_line(rect.position + Vector2(8, 2), Vector2(rect.end.x - 8, rect.position.y + 2), Color.WHITE, 1.0, true)

static var _font: FontFile


## 字は DotGothic16。ただしロシア語では、キリル文字だけ半角の Unifont（DotGothic16 のキリル文字は
## 全角の幅で、窓に入りきらない）を先に使い、ほかの字は DotGothic16 にまかせる。
static func font() -> FontFile:
	if _font == null:
		var dot: FontFile = _crisp(load("res://assets/fonts/DotGothic16-Regular.ttf"))
		_font = dot
		if Engine.get_main_loop() and Game.lang == "ru":
			_font = _crisp(load("res://assets/fonts/Unifont-Cyrillic.otf"))
			_font.fallbacks = [dot]
	return _font


static func _crisp(f: FontFile) -> FontFile:
	f.antialiasing = TextServer.FONT_ANTIALIASING_NONE
	f.hinting = TextServer.HINTING_NONE
	f.subpixel_positioning = TextServer.SUBPIXEL_POSITIONING_DISABLED
	return f


static func label(text: String, color := TEXT, size := 16) -> Label:
	var l := Label.new()
	l.text = text
	l.add_theme_color_override("font_color", color)
	l.add_theme_color_override("font_shadow_color", Color(INK, 0.85))
	l.add_theme_constant_override("shadow_offset_x", 1)
	l.add_theme_constant_override("shadow_offset_y", 1)
	if size != 16:
		l.add_theme_font_size_override("font_size", size)
	l.mouse_filter = Control.MOUSE_FILTER_IGNORE
	return l


## 字にふちどり（大きな見出し・知らせ）。
static func outlined(text: String, color := TEXT, size := 16, outline := 4) -> Label:
	var l := label(text, color, size)
	l.add_theme_color_override("font_outline_color", INK)
	l.add_theme_constant_override("outline_size", outline)
	return l


static func rounded(rect: Rect2, radius: float, color: Color, border := 0.0, border_color := Color.TRANSPARENT, fill := true) -> StyleBoxFlat:
	var box := StyleBoxFlat.new()
	box.bg_color = color
	box.draw_center = fill
	box.set_corner_radius_all(int(radius))
	box.corner_detail = 6
	box.anti_aliasing = true
	box.anti_aliasing_size = 0.4
	if border > 0.0:
		box.set_border_width_all(int(border))
		box.border_color = border_color
	return box


## 上から下へ色が変わる四角（角は丸めない。窓の中の帯など）。
static func vgradient(item: CanvasItem, rect: Rect2, top: Color, bottom: Color) -> void:
	item.draw_polygon(
		PackedVector2Array([rect.position, Vector2(rect.end.x, rect.position.y), rect.end, Vector2(rect.position.x, rect.end.y)]),
		PackedColorArray([top, top, bottom, bottom]))


static func hgradient(item: CanvasItem, rect: Rect2, left: Color, right: Color) -> void:
	item.draw_polygon(
		PackedVector2Array([rect.position, Vector2(rect.end.x, rect.position.y), rect.end, Vector2(rect.position.x, rect.end.y)]),
		PackedColorArray([left, right, right, left]))


static func diamond(item: CanvasItem, at: Vector2, r: float, color: Color) -> void:
	item.draw_colored_polygon(PackedVector2Array([at + Vector2(0, -r), at + Vector2(r, 0), at + Vector2(0, r), at + Vector2(-r, 0)]), color)


## 窓の絵（影・中身・ふち・内側の線・四すみの飾り）を、rect に描く。
static func draw_window(item: CanvasItem, rect: Rect2, alpha := 1.0) -> void:
	item.draw_style_box(rounded(rect, 5, Color(0, 0, 0, 0.4 * alpha)), Rect2(rect.position + Vector2(0, 3), rect.size).grow(1))
	var body := rounded(rect, 5, Color(FILL_BOTTOM, 0.92 * alpha), 1, Color(EDGE, 0.48 * alpha))
	item.draw_style_box(body, rect)
	# 上半分が少し明るい（ガラスのような光）。
	var inner := rect.grow(-2)
	vgradient(item, Rect2(inner.position, Vector2(inner.size.x, inner.size.y * 0.55)), Color(FILL_TOP, 0.75 * alpha), Color(FILL_TOP, 0.0))
	item.draw_line(inner.position + Vector2(3, 0.5), Vector2(inner.end.x - 3, inner.position.y + 0.5), Color(1, 1, 1, 0.18 * alpha), 1.0)
	item.draw_style_box(rounded(rect.grow(-3), 3, Color.TRANSPARENT, 1, Color(INNER, 0.16 * alpha), false), rect.grow(-3))
	for corner in [rect.position + Vector2(3, 3), Vector2(rect.end.x - 3, rect.position.y + 3), rect.end - Vector2(3, 3), Vector2(rect.position.x + 3, rect.end.y - 3)]:
		diamond(item, corner, 1.4, Color(GOLD, 0.75 * alpha))
		diamond(item, corner, 0.5, Color(1, 1, 1, 0.5 * alpha))


## 窓。中に部品を入れると、まわりにすきまをあけて並ぶ。open() で、たてに広がって出てくる。
class Win extends PanelContainer:
	var bright := false
	var pad := Vector4(10, 8, 10, 8)

	func _init(margin := Vector4(10, 8, 10, 8)) -> void:
		pad = margin
		var empty := StyleBoxEmpty.new()
		empty.content_margin_left = pad.x
		empty.content_margin_top = pad.y
		empty.content_margin_right = pad.z
		empty.content_margin_bottom = pad.w
		add_theme_stylebox_override("panel", empty)
		mouse_filter = Control.MOUSE_FILTER_STOP

	func _draw() -> void:
		if bright:
			Widgets.draw_paper(self, Rect2(Vector2.ZERO, size))
		else:
			Widgets.draw_window(self, Rect2(Vector2.ZERO, size))

	func open(delay := 0.0) -> Win:
		modulate.a = 0.0
		scale = Vector2(1.0, 0.1)
		var tween := create_tween().set_parallel(true)
		tween.tween_callback(func(): pivot_offset = size / 2.0).set_delay(delay)
		tween.tween_property(self, "scale", Vector2.ONE, 0.18).set_delay(delay).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)
		tween.tween_property(self, "modulate:a", 1.0, 0.12).set_delay(delay)
		return self


## えらぶ項目。えらばれているあいだ、左に金の ▶ がゆれ、うしろに光の帯。
class Item extends Button:
	signal focused
	var bright := false
	var selected := false:
		set(value):
			if selected != value:
				_selected_time = 0.0
			selected = value
			# 選ばれている字は金色。
			add_theme_color_override("font_color", (Color.WHITE if value else Widgets.BLUE_INK) if bright else (Widgets.GOLD if value else Widgets.TEXT))
			if bright:
				for state in ["font_hover_color", "font_pressed_color", "font_hover_pressed_color"]:
					add_theme_color_override(state, Color.WHITE if value else Widgets.BLUE_INK)
				add_theme_constant_override("shadow_offset_x", 0)
				add_theme_constant_override("shadow_offset_y", 0)
			queue_redraw()
	var note := ""
	var _t := 0.0
	var _hover := 0.0
	var _selected_time := 0.0

	func _init(text_: String, note_ := "") -> void:
		text = text_
		note = note_
		flat = true
		focus_mode = Control.FOCUS_NONE
		alignment = HORIZONTAL_ALIGNMENT_LEFT
		custom_minimum_size = Vector2(0, 20)
		var empty := StyleBoxEmpty.new()
		empty.content_margin_left = 16
		empty.content_margin_right = 4
		for state in ["normal", "hover", "pressed", "disabled", "focus", "hover_pressed"]:
			add_theme_stylebox_override(state, empty)
		add_theme_color_override("font_color", Widgets.TEXT)
		add_theme_color_override("font_hover_color", Widgets.GOLD)
		add_theme_color_override("font_pressed_color", Widgets.GOLD)
		add_theme_color_override("font_hover_pressed_color", Widgets.GOLD)
		add_theme_color_override("font_disabled_color", Widgets.SUB)
		add_theme_color_override("font_shadow_color", Color(Widgets.INK, 0.85))
		add_theme_constant_override("shadow_offset_x", 1)
		add_theme_constant_override("shadow_offset_y", 1)
		mouse_entered.connect(func(): focused.emit())

	func _process(dt: float) -> void:
		_t += dt
		_selected_time += dt
		var target := 1.0 if selected or is_hovered() else 0.0
		_hover = move_toward(_hover, target, dt * 7)
		if selected or _hover > 0:
			queue_redraw()

	func _draw() -> void:
		if bright:
			var r := Rect2(0, 0, size.x, size.y)
			var surface := Color("#d6e4df") if disabled else (Widgets.CORAL if selected else Color("#e0f2ed").lerp(Color("#c7e9e4"), _hover))
			draw_style_box(Widgets.rounded(r, 6, Color(0.1, 0.3, 0.35, 0.10)), Rect2(0, 2, size.x, size.y))
			draw_style_box(Widgets.rounded(r, 6, surface), r)
			Widgets.vgradient(self, Rect2(4, 2, size.x - 8, size.y * 0.48), Color(1, 1, 1, 0.18), Color(1, 1, 1, 0))
			draw_line(Vector2(7, 2), Vector2(size.x - 7, 2), Color(1, 1, 1, 0.28), 1, true)
			if selected:
				# One gentle travelling highlight when selection changes.
				var phase := clampf(_selected_time / 0.7, 0, 1)
				var x := 6 + phase * (size.x - 12)
				var shine := sin(phase * PI) * 0.15
				Widgets.hgradient(self, Rect2(maxf(4, x - 14), 3, minf(14, x - 4), size.y - 6), Color(1, 1, 1, 0), Color(1, 1, 1, shine))
			var font_size := get_theme_font_size("font_size")
			draw_string(Widgets.font(), Vector2(16, (size.y + Widgets.font().get_ascent(font_size) - Widgets.font().get_descent(font_size)) / 2), text, HORIZONTAL_ALIGNMENT_LEFT, -1, font_size, Color.WHITE if selected else Widgets.BLUE_INK)
			if selected:
				Widgets.diamond(self, Vector2(8 + sin(_t * 4), size.y / 2), 3, Color("#ffe59b"))
			if note != "":
				draw_string(Widgets.font(), Vector2(size.x - Widgets.font().get_string_size(note, HORIZONTAL_ALIGNMENT_LEFT, -1, 16).x - 5, size.y / 2 + 6), note, HORIZONTAL_ALIGNMENT_LEFT, -1, 16, Color.WHITE if selected else Widgets.BLUE_INK)
			return
		if note != "":
			var f := Widgets.font()
			var w := f.get_string_size(note, HORIZONTAL_ALIGNMENT_LEFT, -1, 16).x
			draw_string(f, Vector2(size.x - w - 4, size.y / 2.0 + 6), note, HORIZONTAL_ALIGNMENT_LEFT, -1, 16, Widgets.GOLD if not disabled else Widgets.SUB)
		if not selected:
			return
		Widgets.hgradient(self, Rect2(2, 2, size.x - 4, size.y - 4), Color(Widgets.TEAL, 0.18), Color(Widgets.GOLD, 0.0))
		var x := 4.0 + absf(sin(_t * 5.0)) * 2.0
		var y := size.y / 2.0
		draw_colored_polygon(PackedVector2Array([Vector2(x, y - 4), Vector2(x + 6, y), Vector2(x, y + 4)]), Widgets.GOLD)
		draw_polyline(PackedVector2Array([Vector2(x, y - 4), Vector2(x + 6, y), Vector2(x, y + 4), Vector2(x, y - 4)]), Widgets.INK, 1.0, true)


## えらぶ項目をたてに並べたもの。↑↓で動き、決めると chosen。
class Menu extends VBoxContainer:
	signal chosen(index: int)
	signal moved(index: int)
	var items: Array[Item] = []
	var index := 0

	func _init() -> void:
		add_theme_constant_override("separation", 0)

	func add(text_: String, note_ := "") -> Item:
		var item := Item.new(text_, note_)
		var i := items.size()
		item.focused.connect(func(): select(i))
		item.pressed.connect(func(): chosen.emit(i))
		items.append(item)
		add_child(item)
		if items.size() == 1:
			item.selected = true
		return item

	func select(i: int) -> void:
		if items.is_empty():
			return
		index = posmod(i, items.size())
		for k in items.size():
			items[k].selected = k == index
		moved.emit(index)

	func move(d: int) -> void:
		select(index + d)

	func activate() -> void:
		if not items.is_empty() and not items[index].disabled:
			chosen.emit(index)


## 丸いボタン（海の中の「巻く」「あげる」）。押しているあいだ、へこんで光る。
class Round extends Button:
	var radius := 22.0
	var hot := Widgets.GOLD
	var key_hint := ""

	func _init(text_: String, r := 22.0, color := Widgets.GOLD, hint := "") -> void:
		text = ""
		set_meta("label", text_)
		radius = r
		hot = color
		key_hint = hint
		focus_mode = Control.FOCUS_NONE
		flat = true
		custom_minimum_size = Vector2(r * 2 + 4, r * 2 + 4)
		size = custom_minimum_size
		var empty := StyleBoxEmpty.new()
		for state in ["normal", "hover", "pressed", "disabled", "focus", "hover_pressed"]:
			add_theme_stylebox_override(state, empty)
		button_down.connect(queue_redraw)
		button_up.connect(queue_redraw)
		mouse_entered.connect(queue_redraw)
		mouse_exited.connect(queue_redraw)

	func _draw() -> void:
		var c := size / 2.0
		var down := is_pressed() or button_pressed
		var lift := 0.0 if down else -1.5
		draw_circle(c + Vector2(0, 3), radius, Color(0, 0, 0, 0.4))
		draw_circle(c + Vector2(0, lift), radius, Color(Widgets.FILL_BOTTOM, 0.92))
		draw_circle(c + Vector2(0, lift - radius * 0.25), radius * 0.72, Color(Widgets.FILL_TOP, 0.6))
		if down:
			draw_circle(c, radius - 2, Color(hot, 0.35))
		draw_arc(c + Vector2(0, lift), radius, 0, TAU, 48, Widgets.EDGE if not is_hovered() else hot, 1.2, true)
		draw_arc(c + Vector2(0, lift), radius - 3, 0, TAU, 48, Color(Widgets.INNER, 0.45), 1.0, true)
		var f := Widgets.font()
		var t: String = get_meta("label")
		var w := f.get_string_size(t, HORIZONTAL_ALIGNMENT_LEFT, -1, 16).x
		draw_string(f, c + Vector2(-w / 2.0 + 1, 7 + lift), t, HORIZONTAL_ALIGNMENT_LEFT, -1, 16, Widgets.INK)
		draw_string(f, c + Vector2(-w / 2.0, 6 + lift), t, HORIZONTAL_ALIGNMENT_LEFT, -1, 16, hot if down else Widgets.TEXT)
		if key_hint != "":
			var kw := f.get_string_size(key_hint, HORIZONTAL_ALIGNMENT_LEFT, -1, 16).x
			var tag := Rect2(c.x - kw / 2.0 - 4, c.y + radius - 7, kw + 8, 17)
			draw_style_box(Widgets.rounded(tag, 4, Color(Widgets.INK, 0.9), 1, Color(Widgets.SUB, 0.8)), tag)
			draw_string(f, Vector2(tag.position.x + 4, tag.end.y - 3), key_hint, HORIZONTAL_ALIGNMENT_LEFT, -1, 16, Widgets.SUB)


## 体力の棒（魚の力など）：減ると、白い跡が少し遅れてついてくる。
class Bar extends Control:
	var bright := false
	var _clock := 0.0
	var value := 1.0
	var trail := 1.0
	var color := Widgets.GOLD
	var color_low := Widgets.RED

	func _process(dt: float) -> void:
		_clock += dt
		if bright and value > 0:
			queue_redraw()
		if trail > value:
			trail = maxf(value, trail - dt * 0.35)
			queue_redraw()
		else:
			trail = value

	func set_value(v: float) -> void:
		value = clampf(v, 0.0, 1.0)
		queue_redraw()

	func _draw() -> void:
		var r := Rect2(Vector2.ZERO, size)
		draw_style_box(Widgets.rounded(r.grow(1), 3, Color("#d6ebe5") if bright else Widgets.INK, 1, Widgets.SEA_BLUE if bright else Color(Widgets.EDGE, 0.8)), r.grow(1))
		var inner := r.grow(-1)
		if trail > value:
			draw_rect(Rect2(inner.position, Vector2(inner.size.x * trail, inner.size.y)), Color(1, 1, 1, 0.85))
		var c := color_low.lerp(color, clampf(value * 2.0, 0.0, 1.0))
		var fill := Rect2(inner.position, Vector2(inner.size.x * value, inner.size.y))
		Widgets.vgradient(self, fill, c.lightened(0.35), c.darkened(0.2))
		draw_line(fill.position + Vector2(0, 1), Vector2(fill.end.x, fill.position.y + 1), Color(1, 1, 1, 0.35), 1.0)

		if bright and fill.size.x > 10:
			var x := fill.position.x + fposmod(_clock * 28, fill.size.x)
			var w := minf(8, fill.end.x - x)
			Widgets.hgradient(self, Rect2(x, fill.position.y, w, fill.size.y), Color(1, 1, 1, 0.0), Color(1, 1, 1, 0.35))
