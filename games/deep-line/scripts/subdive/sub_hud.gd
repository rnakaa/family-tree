class_name SubHud
extends CanvasLayer
## 潜水艇モードの画面の上のもの：2人の窓（名前・船体と酸素の棒）、まん中のスコアと深さ、案内、
## 右はしの酸素の棒（自分）、酸素がなくなったときの「緊急浮上！」の帯、
## 終わったときのスコアの画面（とれた魚の絵と数、2人の点、最深、いちばんの大物、もらったコイン）。

const W := 480
const H := 270

var root: Control
var panels := {}
var score_label: Label
var depth_label: Label
var hint: Label
var result_box: Control
var self_id := ""
var players: Array = []
var _hint_time := 8.0
var _score := 0
var _shown_score := 0.0
## 右はしの酸素の棒（自分の酸素・いちばん上・見せている量）。
var oxygen_bar: Control
var _oxygen := 60.0
var _oxygen_max := 60.0
var _oxygen_shown := 60.0
## 緊急浮上の帯（自分が緊急浮上のあいだ出る）。
var banner: Control
var _banner_on := false
var _banner_t := 0.0
var _clock := 0.0
## スコアの画面を出したあと（酸素の棒と帯は出さない）。
var _over := false


func _ready() -> void:
	layer = 11
	var theme := Theme.new()
	theme.default_font = Widgets.font()
	theme.default_font_size = 16
	root = Control.new()
	root.size = Vector2(W, H)
	root.theme = theme
	root.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(root)
	score_label = Widgets.outlined("0", Widgets.GOLD, 32, 6)
	score_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	score_label.size = Vector2(160, 34)
	score_label.position = Vector2((W - 160) / 2.0, 2)
	root.add_child(score_label)
	depth_label = Widgets.outlined("0 m", Widgets.TEXT, 16, 4)
	depth_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	depth_label.size = Vector2(160, 18)
	depth_label.position = Vector2((W - 160) / 2.0, 36)
	root.add_child(depth_label)
	hint = Widgets.outlined(Game.t("sub_hint"), Widgets.TEXT, 16, 4)
	hint.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	hint.size = Vector2(W, 18)
	hint.position = Vector2(0, H - 24)
	root.add_child(hint)
	var waiting := Widgets.outlined(Game.t("sub_waiting"), Widgets.SUB, 16, 4)
	waiting.name = "Waiting"
	waiting.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	waiting.size = Vector2(W, 18)
	waiting.position = Vector2(0, H / 2.0)
	root.add_child(waiting)
	oxygen_bar = Control.new()
	oxygen_bar.mouse_filter = Control.MOUSE_FILTER_IGNORE
	oxygen_bar.position = Vector2(W - 26, 92)
	oxygen_bar.size = Vector2(20, 148)
	oxygen_bar.draw.connect(_draw_oxygen)
	oxygen_bar.visible = false
	root.add_child(oxygen_bar)
	banner = Control.new()
	banner.mouse_filter = Control.MOUSE_FILTER_IGNORE
	banner.size = Vector2(W, 52)
	banner.position = Vector2(-W, 164)
	banner.draw.connect(_draw_banner)
	banner.visible = false
	root.add_child(banner)


func setup(id: String, list: Array) -> void:
	self_id = id
	players = list


## 2人の窓：左に1人目（黄色）、右に2人目（青緑）。
func _panel(index: int, id: String, name: String) -> Dictionary:
	var win := Widgets.Win.new(Vector4(10, 5, 10, 6))
	win.custom_minimum_size = Vector2(132, 0)
	win.mouse_filter = Control.MOUSE_FILTER_IGNORE
	root.add_child(win)
	var col := VBoxContainer.new()
	col.add_theme_constant_override("separation", 3)
	win.add_child(col)
	var top := HBoxContainer.new()
	col.add_child(top)
	var color := Color("#ffd84a") if index == 0 else Color("#4fc8d8")
	var label := Widgets.label(name, color)
	label.clip_text = true
	label.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	top.add_child(label)
	if id == self_id:
		top.add_child(Widgets.label(Game.t("sub_you"), Widgets.SUB))
	var bar := Widgets.Bar.new()
	bar.color = Widgets.GREEN
	bar.custom_minimum_size = Vector2(0, 6)
	col.add_child(bar)
	# 酸素（青い細い棒）。
	var air := Widgets.Bar.new()
	air.color = Color("#5ab0e0")
	air.color_low = Widgets.RED
	air.custom_minimum_size = Vector2(0, 3)
	col.add_child(air)
	var bottom := HBoxContainer.new()
	col.add_child(bottom)
	var catches := Widgets.label("", Widgets.SUB)
	catches.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	bottom.add_child(catches)
	# 緊急浮上のさいちゅう（赤く点滅）。
	var alert := Widgets.label(Game.t("sub_emergency_short"), Widgets.RED)
	alert.visible = false
	bottom.add_child(alert)
	win.resized.connect(func(): win.position = Vector2(8 if index == 0 else W - 8 - win.size.x, 8))
	win.open(index * 0.05)
	return {"win": win, "bar": bar, "air": air, "catches": catches, "alert": alert}


func update_state(data: Dictionary) -> void:
	var waiting := root.get_node_or_null("Waiting")
	if waiting:
		waiting.queue_free()
	for i in data.subs.size():
		var s: Dictionary = data.subs[i]
		if not panels.has(s.id):
			panels[s.id] = _panel(i, s.id, String(s.name))
		var p: Dictionary = panels[s.id]
		p.bar.set_value(float(s.hull) / maxf(1.0, float(s.get("hullMax", 100))))
		var o2 := float(s.get("oxygen", 60.0))
		var o2_max := maxf(1.0, float(s.get("oxygenMax", 60.0)))
		p.air.set_value(o2 / o2_max)
		var sos: bool = s.get("emergency", false)
		p.alert.visible = sos
		p.alert.set_meta("on", sos)
		if s.id == self_id:
			_oxygen = o2
			_oxygen_max = o2_max
			oxygen_bar.visible = not _over
			if sos != _banner_on and not _over:
				_set_banner(sos)
		var count := 0
		for c in data.catches:
			if s.id in c.by:
				count += 1
		p.catches.text = Game.t("caught_count", {"n": count})
	_score = int(data.score)


func set_depth(depth: float, _darkness: float) -> void:
	depth_label.text = "%d m" % int(depth)


## 緊急浮上が始まった（自分なら帯、相手なら窓の印は update_state が出す）。
func emergency(_who: String, mine: bool) -> void:
	if mine and not _banner_on:
		_set_banner(true)


## 帯：左から横いっぱいにすべりこみ、終わると右へぬける。
func _set_banner(on: bool) -> void:
	_banner_on = on
	var tween := banner.create_tween()
	if on:
		banner.visible = true
		banner.position.x = -W
		_banner_t = 0.0
		tween.tween_property(banner, "position:x", 0.0, 0.28).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)
	else:
		tween.tween_property(banner, "position:x", float(W), 0.3).set_trans(Tween.TRANS_CUBIC).set_ease(Tween.EASE_IN)
		tween.tween_callback(func(): banner.visible = _banner_on)


func _draw_banner() -> void:
	var f := Widgets.font()
	var h := banner.size.y
	# まん中の赤い帯（点滅）と、上下の黄色と黒のしま（流れる）。
	var blink := 0.5 + 0.5 * sin(_banner_t * 10.0)
	banner.draw_rect(Rect2(0, 8, W, h - 16), Color("#8a1424").lerp(Color("#d0243a"), blink * 0.6))
	banner.draw_rect(Rect2(0, 10, W, 2), Color(1, 1, 1, 0.25))
	for edge in [0.0, h - 8.0]:
		banner.draw_rect(Rect2(0, edge, W, 8), Color("#ffd84a"))
		var shift := fmod(_banner_t * 30.0, 16.0)
		for i in range(-2, int(W / 16.0) + 2):
			var x := i * 16.0 + shift
			banner.draw_colored_polygon(PackedVector2Array([Vector2(x, edge + 8), Vector2(x + 8, edge), Vector2(x + 16, edge), Vector2(x + 8, edge + 8)]), Color("#1a1c2c"))
	var text := Game.t("sub_emergency")
	var size := 32
	var w := f.get_string_size(text, HORIZONTAL_ALIGNMENT_LEFT, -1, size).x
	var at := Vector2((W - w) / 2.0, h / 2.0 + 11)
	banner.draw_string_outline(f, at, text, HORIZONTAL_ALIGNMENT_LEFT, -1, size, 6, Widgets.INK)
	banner.draw_string(f, at, text, HORIZONTAL_ALIGNMENT_LEFT, -1, size, Color.WHITE.lerp(Color("#ffd84a"), blink))


## 右はしの酸素の棒：上に「O2」、下から青くたまり、少なくなると赤く点滅する。下に残りの秒。
func _draw_oxygen() -> void:
	var f := Widgets.font()
	var c := oxygen_bar
	var ratio := clampf(_oxygen_shown / _oxygen_max, 0.0, 1.0)
	var low := ratio < 0.25
	var flash := low and int(_clock * 6.0) % 2 == 0
	var title_w := f.get_string_size("O2", HORIZONTAL_ALIGNMENT_LEFT, -1, 16).x
	c.draw_string_outline(f, Vector2((c.size.x - title_w) / 2.0, 12), "O2", HORIZONTAL_ALIGNMENT_LEFT, -1, 16, 4, Widgets.INK)
	c.draw_string(f, Vector2((c.size.x - title_w) / 2.0, 12), "O2", HORIZONTAL_ALIGNMENT_LEFT, -1, 16, Widgets.RED if flash else Color("#8fd3f0"))
	var frame := Rect2(4, 16, 12, c.size.y - 34)
	c.draw_style_box(Widgets.rounded(frame.grow(1), 3, Widgets.INK, 1, Color(Widgets.EDGE, 0.8)), frame.grow(1))
	var inner := frame.grow(-1)
	var fill_h := inner.size.y * ratio
	var fill := Rect2(inner.position.x, inner.end.y - fill_h, inner.size.x, fill_h)
	var col := Color("#3b82c4").lerp(Color("#8fd3f0"), 0.4)
	if low:
		col = Widgets.RED if flash else Color("#d0443a")
	Widgets.hgradient(c, fill, col.lightened(0.3), col.darkened(0.15))
	# 泡の粒（中を上がっていく）。
	for i in 3:
		var y := fposmod(-_clock * 18.0 - i * 23.0, maxf(1.0, fill_h))
		if fill_h > 6.0:
			c.draw_circle(Vector2(inner.position.x + 3.0 + i * 2.5, inner.end.y - y), 1.0, Color(1, 1, 1, 0.55))
	# 30 秒ごとの目もり。
	var step := 30.0 / _oxygen_max
	var k := step
	while k < 1.0:
		var ty := inner.end.y - inner.size.y * k
		c.draw_line(Vector2(inner.position.x, ty), Vector2(inner.position.x + 3, ty), Color(Widgets.INK, 0.8), 1.0)
		k += step
	var secs := "%d" % int(ceil(_oxygen_shown))
	var sw := f.get_string_size(secs, HORIZONTAL_ALIGNMENT_LEFT, -1, 16).x
	c.draw_string_outline(f, Vector2((c.size.x - sw) / 2.0, c.size.y - 2), secs, HORIZONTAL_ALIGNMENT_LEFT, -1, 16, 4, Widgets.INK)
	c.draw_string(f, Vector2((c.size.x - sw) / 2.0, c.size.y - 2), secs, HORIZONTAL_ALIGNMENT_LEFT, -1, 16, Widgets.RED if low else Widgets.TEXT)


func _process(dt: float) -> void:
	_clock += dt
	_oxygen_shown = lerpf(_oxygen_shown, _oxygen, minf(1.0, dt * 8.0))
	if oxygen_bar.visible:
		oxygen_bar.queue_redraw()
	if banner.visible:
		_banner_t += dt
		banner.queue_redraw()
	for id in panels:
		var alert: Label = panels[id].alert
		if alert.get_meta("on", false):
			alert.visible = int(_clock * 4.0) % 2 == 0
	_shown_score = lerpf(_shown_score, float(_score), minf(1.0, dt * 6.0))
	score_label.text = str(int(round(_shown_score)))
	if _hint_time > 0.0:
		_hint_time -= dt
		hint.modulate.a = clampf(_hint_time / 1.0, 0.0, 1.0)
		if _hint_time <= 0.0:
			hint.text = Game.t("sub_return_hint")
			_hint_time = -1.0
			hint.modulate.a = 0.7


## とれたものの名前（魚は図鑑の名前、サメ・鉱石・宝箱は言葉の表から）。
static func catch_name(id: String) -> String:
	var entry: Dictionary = Game.fish_by_id.get(id, {})
	if not entry.is_empty():
		return Game.pick(entry.name)
	var key := "sub_item_" + id.replace("-", "_")
	if Game.texts.has(key):
		return Game.t(key)
	return Game.t("sub_treasure")


## スコアの画面。coins はもらったコイン。
func show_result(data: Dictionary, coins := 0) -> void:
	hint.visible = false
	score_label.visible = false
	depth_label.visible = false
	_over = true
	oxygen_bar.visible = false
	banner.visible = false
	_banner_on = false
	for id in panels:
		panels[id].win.visible = false
	var shade := ColorRect.new()
	shade.color = Color(Widgets.INK, 0.45)
	shade.size = Vector2(W, H)
	shade.mouse_filter = Control.MOUSE_FILTER_IGNORE
	root.add_child(shade)
	var title_key: String = {"returned": "sub_returned", "broken": "sub_broken", "left": "sub_left"}.get(data.result, "sub_broken")
	var title := Widgets.outlined(Game.t(title_key), Widgets.GOLD if data.result == "returned" else Widgets.RED, 32, 6)
	title.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	title.size = Vector2(W, 36)
	title.position = Vector2(0, 10)
	title.pivot_offset = Vector2(W / 2.0, 18)
	title.scale = Vector2(1.8, 1.8)
	root.add_child(title)
	title.create_tween().tween_property(title, "scale", Vector2.ONE, 0.35).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)

	var win := Widgets.Win.new(Vector4(14, 10, 14, 10))
	win.custom_minimum_size = Vector2(420, 0)
	win.mouse_filter = Control.MOUSE_FILTER_IGNORE
	root.add_child(win)
	var col := VBoxContainer.new()
	col.add_theme_constant_override("separation", 4)
	win.add_child(col)
	# 合計の点（数えあがる）。
	var total := Widgets.label(Game.t("sub_total", {"n": 0}), Widgets.GOLD, 32)
	total.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	col.add_child(total)
	var final_score := int(data.get("finalScore", data.score) if data.get("finalScore") != null else data.score)
	total.create_tween().tween_method(func(v): total.text = Game.t("sub_total", {"n": int(v)}), 0.0, float(final_score), 1.2).set_ease(Tween.EASE_OUT).set_trans(Tween.TRANS_CUBIC)
	if data.result == "returned":
		var bonus := Widgets.label(Game.t("sub_bonus"), Widgets.GREEN)
		bonus.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		col.add_child(bonus)
	# 2人の点。
	for i in data.subs.size():
		var s: Dictionary = data.subs[i]
		var n := 0
		var points := 0
		for c in data.catches:
			if s.id in c.by:
				n += 1
				points += int(c.points) / c.by.size()
		var row := HBoxContainer.new()
		col.add_child(row)
		var who := Widgets.label(Game.t("sub_you") if s.id == self_id else String(s.name), Color("#ffd84a") if i == 0 else Color("#4fc8d8"))
		who.custom_minimum_size = Vector2(110, 0)
		who.clip_text = true
		row.add_child(who)
		row.add_child(Widgets.label(Game.t("sub_player_line", {"n": n, "p": points, "d": int(s.deepest)}), Widgets.TEXT))
	# とれたものの絵と数。
	var counts := {}
	var best := {}
	for c in data.catches:
		counts[c.species] = int(counts.get(c.species, 0)) + 1
		if best.is_empty() or int(c.points) > int(best.points):
			best = c
	if counts.is_empty():
		col.add_child(Widgets.label(Game.t("sub_none"), Widgets.SUB))
	else:
		var grid := GridContainer.new()
		grid.columns = 6
		grid.add_theme_constant_override("h_separation", 6)
		col.add_child(grid)
		for id in counts:
			var cell := HBoxContainer.new()
			var icon := TextureRect.new()
			icon.texture = Sheet.still(id)
			icon.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
			icon.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
			icon.custom_minimum_size = Vector2(28, 18)
			icon.texture_filter = CanvasItem.TEXTURE_FILTER_LINEAR
			cell.add_child(icon)
			cell.add_child(Widgets.label("×%d" % int(counts[id]), Widgets.TEXT))
			grid.add_child(cell)
		col.add_child(Widgets.label(Game.t("sub_best", {"name": catch_name(String(best.species))}), Widgets.GOLD))
	# 釣りと同じコイン（お店で潜水艇を強くできる）。
	if coins > 0:
		var coin_row := HBoxContainer.new()
		coin_row.alignment = BoxContainer.ALIGNMENT_CENTER
		coin_row.add_theme_constant_override("separation", 4)
		var coin := TextureRect.new()
		coin.texture = Sheet.still("coin")
		coin.stretch_mode = TextureRect.STRETCH_KEEP_CENTERED
		coin_row.add_child(coin)
		coin_row.add_child(Widgets.label(Game.t("sub_coins", {"n": coins}), Widgets.GOLD))
		col.add_child(coin_row)
	win.resized.connect(func(): win.position = Vector2(roundf((W - win.size.x) / 2.0), 48))
	win.open(0.2)
