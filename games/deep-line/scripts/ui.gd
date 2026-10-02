class_name GameUI
extends CanvasLayer
## 画面の上のもの：コイン・深さ・糸の張りのゲージ・ボタン・知らせ・結果・お店・図鑑。
## 絵はすべて画面の大きさ（480×270）のピクセルで置く。字は DotGothic16 の 16px（ぼかさない）。

signal cast_pressed
signal cast_released
signal shop_opened
signal dex_opened
signal reel_button(down: bool)
signal surface_pressed
signal result_closed
signal panel_closed

const W := 480
const H := 270
const INK := Color("#0b0e1a")
const NAVY := Color("#10183a")
const PANEL := Color("#1b2a5c")
const EDGE := Color("#8fd3f0")
const GOLD := Color("#ffd84a")
const WHITE := Color("#e0e8f0")
const RED := Color("#d0443a")
const GREEN := Color("#6fd6a0")
const MUTED := Color("#7a8698")

var font: FontFile
var theme_ui: Theme

var coin_label: Label
var depth_label: Label
var zone_label: Label
var hint_label: Label
var toast_label: Label
var bite_label: Label
var surface_bar: HBoxContainer
var dive_bar: Control
var reel_btn: Button
var up_btn: Button
var gauge: Control
var power_bar: Control
var overlay: Control

var tension := 0.0
var stamina := 1.0
var power := -1.0
var _toast_time := 0.0


func _ready() -> void:
	layer = 10
	font = load("res://assets/fonts/DotGothic16-Regular.ttf")
	font.antialiasing = TextServer.FONT_ANTIALIASING_NONE
	font.hinting = TextServer.HINTING_NONE
	font.subpixel_positioning = TextServer.SUBPIXEL_POSITIONING_DISABLED
	theme_ui = _make_theme()
	var root := Control.new()
	root.size = Vector2(W, H)
	root.theme = theme_ui
	root.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(root)

	# 左上：コイン。右上：深さとゾーン。
	var coin_box := HBoxContainer.new()
	coin_box.position = Vector2(8, 6)
	coin_box.add_theme_constant_override("separation", 4)
	root.add_child(coin_box)
	var coin := TextureRect.new()
	coin.texture = Sheet.still("coin")
	coin.custom_minimum_size = Vector2(8, 16)
	coin.stretch_mode = TextureRect.STRETCH_KEEP_CENTERED
	coin_box.add_child(coin)
	coin_label = _label("0", GOLD)
	coin_box.add_child(coin_label)

	depth_label = _label("", WHITE)
	depth_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	depth_label.position = Vector2(W - 168, 6)
	depth_label.size = Vector2(160, 16)
	root.add_child(depth_label)
	zone_label = _label("", EDGE)
	zone_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	zone_label.position = Vector2(W - 168, 22)
	zone_label.size = Vector2(160, 16)
	root.add_child(zone_label)

	hint_label = _label("", WHITE)
	hint_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	hint_label.position = Vector2(0, H - 56)
	hint_label.size = Vector2(W, 16)
	hint_label.add_theme_color_override("font_outline_color", INK)
	hint_label.add_theme_constant_override("outline_size", 4)
	root.add_child(hint_label)

	toast_label = _label("", WHITE)
	toast_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	toast_label.position = Vector2(0, 72)
	toast_label.size = Vector2(W, 16)
	toast_label.add_theme_color_override("font_outline_color", INK)
	toast_label.add_theme_constant_override("outline_size", 4)
	root.add_child(toast_label)

	bite_label = _label(Game.t("bite"), GOLD)
	bite_label.add_theme_font_size_override("font_size", 32)
	bite_label.add_theme_color_override("font_outline_color", INK)
	bite_label.add_theme_constant_override("outline_size", 6)
	bite_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	bite_label.position = Vector2(0, 100)
	bite_label.size = Vector2(W, 32)
	bite_label.visible = false
	root.add_child(bite_label)

	# 水の上：投げる・お店・図鑑。
	surface_bar = HBoxContainer.new()
	surface_bar.add_theme_constant_override("separation", 6)
	surface_bar.position = Vector2(8, H - 32)
	surface_bar.size = Vector2(W - 16, 24)
	surface_bar.alignment = BoxContainer.ALIGNMENT_CENTER
	root.add_child(surface_bar)
	var cast := _button(Game.t("cast"), true)
	cast.button_down.connect(func(): cast_pressed.emit())
	cast.button_up.connect(func(): cast_released.emit())
	cast.custom_minimum_size = Vector2(120, 24)
	surface_bar.add_child(cast)
	var shop := _button(Game.t("port"))
	shop.pressed.connect(func(): shop_opened.emit())
	surface_bar.add_child(shop)
	var dex := _button(Game.t("dex"))
	dex.pressed.connect(func(): dex_opened.emit())
	surface_bar.add_child(dex)

	# 海の中：あげる（左下）・巻く（右下、押しているあいだ）。
	dive_bar = Control.new()
	dive_bar.mouse_filter = Control.MOUSE_FILTER_IGNORE
	dive_bar.size = Vector2(W, H)
	root.add_child(dive_bar)
	up_btn = _button(Game.t("surface"))
	up_btn.position = Vector2(8, H - 32)
	up_btn.pressed.connect(func(): surface_pressed.emit())
	dive_bar.add_child(up_btn)
	reel_btn = _button(Game.t("reel_up"), true)
	reel_btn.position = Vector2(W - 88, H - 40)
	reel_btn.custom_minimum_size = Vector2(80, 32)
	reel_btn.button_down.connect(func(): reel_button.emit(true))
	reel_btn.button_up.connect(func(): reel_button.emit(false))
	dive_bar.add_child(reel_btn)

	# 糸の張りと魚の力のゲージ（右のふち）。
	gauge = Control.new()
	gauge.position = Vector2(W - 34, 56)
	gauge.size = Vector2(26, 150)
	gauge.mouse_filter = Control.MOUSE_FILTER_IGNORE
	gauge.draw.connect(_draw_gauge)
	root.add_child(gauge)

	power_bar = Control.new()
	power_bar.position = Vector2(W / 2 - 60, H - 46)
	power_bar.size = Vector2(120, 8)
	power_bar.mouse_filter = Control.MOUSE_FILTER_IGNORE
	power_bar.draw.connect(_draw_power)
	root.add_child(power_bar)

	overlay = Control.new()
	overlay.size = Vector2(W, H)
	overlay.mouse_filter = Control.MOUSE_FILTER_IGNORE
	root.add_child(overlay)

	Game.changed.connect(refresh)
	refresh()
	mode("surface")


func _make_theme() -> Theme:
	var th := Theme.new()
	th.default_font = font
	th.default_font_size = 16
	th.set_color("font_color", "Label", WHITE)
	for state in ["normal", "hover", "pressed", "disabled", "focus"]:
		var box := StyleBoxFlat.new()
		box.bg_color = {"normal": PANEL, "hover": Color("#23407a"), "pressed": Color("#2c5e9e"), "disabled": NAVY, "focus": PANEL}[state]
		box.border_color = EDGE if state != "disabled" else MUTED
		box.set_border_width_all(1)
		box.set_content_margin_all(4)
		box.content_margin_left = 8
		box.content_margin_right = 8
		box.shadow_color = INK
		box.shadow_size = 0
		box.shadow_offset = Vector2(0, 2)
		if state == "focus":
			box.draw_center = false
			box.border_color = GOLD
		th.set_stylebox(state, "Button", box)
	th.set_color("font_color", "Button", WHITE)
	th.set_color("font_hover_color", "Button", GOLD)
	th.set_color("font_pressed_color", "Button", GOLD)
	th.set_color("font_disabled_color", "Button", MUTED)
	var panel := StyleBoxFlat.new()
	panel.bg_color = Color(NAVY, 0.96)
	panel.border_color = EDGE
	panel.set_border_width_all(1)
	panel.set_content_margin_all(10)
	th.set_stylebox("panel", "PanelContainer", panel)
	return th


func _label(text: String, color := WHITE) -> Label:
	var label := Label.new()
	label.text = text
	label.add_theme_color_override("font_color", color)
	label.mouse_filter = Control.MOUSE_FILTER_IGNORE
	return label


func _button(text: String, primary := false) -> Button:
	var button := Button.new()
	button.text = text
	button.focus_mode = Control.FOCUS_NONE
	if primary:
		button.add_theme_color_override("font_color", GOLD)
	return button


func refresh() -> void:
	coin_label.text = str(Game.coins)


## 画面の場面：surface（水の上）・dive（潜る）・reel（引き上げる）・none（結果など）。
func mode(name: String) -> void:
	surface_bar.visible = name == "surface"
	dive_bar.visible = name == "dive"
	gauge.visible = name == "reel"
	power_bar.visible = false
	bite_label.visible = false
	# 案内の文：水の上はボタンの上、海の中は画面の上（ボタンに重ならないように）。
	hint_label.position.y = H - 56 if name == "surface" else 40
	match name:
		"surface":
			hint_label.text = Game.t("hold_to_cast")
			zone_label.text = Game.t("best_depth", {"n": Game.best_depth})
			depth_label.text = ""
		"dive":
			hint_label.text = Game.t("steer_hint")
		"reel":
			hint_label.text = Game.t("reel_hint")
		_:
			hint_label.text = ""


func set_depth(depth_m: float) -> void:
	depth_label.text = "%d m" % int(maxf(0.0, depth_m))
	zone_label.text = Game.pick(Game.zone_at(depth_m).name)


func set_power(value: float) -> void:
	power = value
	power_bar.visible = value >= 0.0
	power_bar.queue_redraw()


func set_fight(t: float, s: float) -> void:
	tension = t
	stamina = s
	gauge.queue_redraw()


func show_bite(on: bool) -> void:
	bite_label.visible = on
	if on:
		hint_label.text = Game.t("hook_hint")


func toast(text: String, seconds := 2.2) -> void:
	toast_label.text = text
	_toast_time = seconds


func _process(dt: float) -> void:
	if _toast_time > 0.0:
		_toast_time -= dt
		toast_label.modulate.a = clampf(_toast_time / 0.4, 0.0, 1.0)
		if _toast_time <= 0.0:
			toast_label.text = ""
	if bite_label.visible:
		bite_label.scale = Vector2.ONE * (1.0 if int(Time.get_ticks_msec() / 120) % 2 == 0 else 1.0)
		bite_label.modulate = GOLD if int(Time.get_ticks_msec() / 120) % 2 == 0 else WHITE


func _draw_gauge() -> void:
	# 糸の張り（縦の棒）：下がたるみ（灰色）、真ん中がちょうどよい（緑）、上が危ない（赤）。
	var bar := Rect2(0, 12, 10, 136)
	gauge.draw_rect(bar.grow(1), INK)
	var slack_h := bar.size.y * ReelModel.SLACK / 1.25
	var danger_y := bar.size.y * (1.0 - ReelModel.DANGER / 1.25)
	gauge.draw_rect(Rect2(bar.position.x, bar.end.y - slack_h, bar.size.x, slack_h), Color("#4a5468"))
	gauge.draw_rect(Rect2(bar.position.x, bar.position.y + danger_y, bar.size.x, bar.size.y - danger_y - slack_h), Color("#1a6a6e"))
	gauge.draw_rect(Rect2(bar.position, Vector2(bar.size.x, danger_y)), Color("#8a2434"))
	var fill := clampf(tension / 1.25, 0.0, 1.0) * bar.size.y
	var color := RED if tension > ReelModel.DANGER else (MUTED if tension < ReelModel.SLACK else GREEN)
	gauge.draw_rect(Rect2(bar.position.x + 2, bar.end.y - fill, bar.size.x - 4, fill), color)
	# 魚の力（細い棒）。
	var fish_bar := Rect2(16, 12, 6, 136)
	gauge.draw_rect(fish_bar.grow(1), INK)
	var h := stamina * fish_bar.size.y
	gauge.draw_rect(Rect2(fish_bar.position.x, fish_bar.end.y - h, fish_bar.size.x, h), GOLD)
	gauge.draw_string(font, Vector2(-6, 8), Game.t("tension"), HORIZONTAL_ALIGNMENT_LEFT, -1, 16, WHITE)


func _draw_power() -> void:
	if power < 0.0:
		return
	power_bar.draw_rect(Rect2(Vector2.ZERO, power_bar.size).grow(1), INK)
	power_bar.draw_rect(Rect2(Vector2.ZERO, Vector2(power_bar.size.x * power, power_bar.size.y)), GOLD.lerp(RED, power))


# 結果・お店・図鑑 -------------------------------------------------------------

func _clear_overlay() -> void:
	for child in overlay.get_children():
		child.queue_free()


func _panel(width: int) -> VBoxContainer:
	_clear_overlay()
	var shade := ColorRect.new()
	shade.color = Color(INK, 0.55)
	shade.size = Vector2(W, H)
	overlay.add_child(shade)
	var panel := PanelContainer.new()
	panel.custom_minimum_size = Vector2(width, 0)
	overlay.add_child(panel)
	var box := VBoxContainer.new()
	box.add_theme_constant_override("separation", 6)
	panel.add_child(box)
	panel.resized.connect(func(): panel.position = (Vector2(W, H) - panel.size) / 2.0)
	return box


func close_overlay() -> void:
	_clear_overlay()


func show_result(entry: Dictionary, length_cm: int, first: bool, price: int) -> void:
	var box := _panel(400)
	var relic: bool = entry.kind == "relic"
	var title := _label(Game.t("found") if relic else Game.t("caught"), GOLD)
	box.add_child(title)
	# 左に大きくした絵、右に名前・大きさ・図鑑の文。
	var row := HBoxContainer.new()
	row.add_theme_constant_override("separation", 10)
	box.add_child(row)
	var pic := TextureRect.new()
	pic.texture = Sheet.still(entry.id)
	var size := pic.texture.get_size()
	var scale := 6 if size.x <= 16 else (3 if size.x <= 32 else 2)
	pic.custom_minimum_size = size * scale
	pic.stretch_mode = TextureRect.STRETCH_SCALE
	pic.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	pic.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	row.add_child(pic)
	var info := VBoxContainer.new()
	info.add_theme_constant_override("separation", 2)
	info.custom_minimum_size = Vector2(380 - size.x * scale - 10, 0)
	row.add_child(info)
	info.add_child(_label(Game.pick(entry.name), WHITE))
	if not relic:
		info.add_child(_label(Game.t("length", {"n": length_cm}), EDGE))
	if first:
		info.add_child(_label(Game.t("new_entry"), GOLD))
		var dex_text := _label(Game.pick(entry.dex), WHITE)
		dex_text.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		dex_text.custom_minimum_size = Vector2(info.custom_minimum_size.x, 0)
		info.add_child(dex_text)
	var money := _label(Game.t("kept_relic") if relic else Game.t("sold_for", {"n": price}), GOLD)
	box.add_child(money)
	var ok := _button(Game.t("ok"), true)
	ok.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	ok.pressed.connect(func():
		close_overlay()
		result_closed.emit())
	box.add_child(ok)


func show_shop() -> void:
	var box := _panel(340)
	var title := _label(Game.t("port"), GOLD)
	box.add_child(title)
	box.add_child(_label(Game.t("store_lead"), MUTED))
	for kind in ["reel", "line", "rod"]:
		var info: Dictionary = Game.upgrades[kind]
		var row := HBoxContainer.new()
		row.add_theme_constant_override("separation", 8)
		var name := _label("%s  %s" % [Game.pick(info.name), Game.t("level", {"n": Game.levels[kind] + 1})], WHITE)
		name.custom_minimum_size = Vector2(110, 0)
		row.add_child(name)
		var value := Game.stat(kind)
		var shown := ("%d m" % int(value)) if kind == "reel" else ("×%.2f" % value)
		var effect := _label("%s %s" % [Game.pick(info.effect), shown], EDGE)
		effect.custom_minimum_size = Vector2(110, 0)
		row.add_child(effect)
		var price := Game.next_price(kind)
		var buy := _button(Game.t("max_level") if price < 0 else Game.t("buy", {"n": price}), price >= 0)
		buy.disabled = price < 0 or Game.coins < price
		buy.pressed.connect(func():
			if Game.buy(kind):
				show_shop())
		row.add_child(buy)
		box.add_child(row)
	var close := _button(Game.t("close"))
	close.size_flags_horizontal = Control.SIZE_SHRINK_END
	close.pressed.connect(func():
		close_overlay()
		panel_closed.emit())
	box.add_child(close)


func show_dex() -> void:
	var box := _panel(420)
	var total := Game.fish.size()
	var title := _label("%s   %s" % [Game.t("dex"), Game.t("dex_lead", {"n": Game.dex.size(), "m": total})], GOLD)
	box.add_child(title)
	var grid := GridContainer.new()
	grid.columns = 4
	grid.add_theme_constant_override("h_separation", 6)
	grid.add_theme_constant_override("v_separation", 4)
	box.add_child(grid)
	var detail := _label("", WHITE)
	detail.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	detail.custom_minimum_size = Vector2(400, 48)
	for entry in Game.fish:
		var known: bool = Game.dex.has(entry.id)
		var cell := Button.new()
		cell.focus_mode = Control.FOCUS_NONE
		cell.custom_minimum_size = Vector2(94, 40)
		cell.icon = Sheet.still(entry.id)
		cell.add_theme_constant_override("icon_max_width", 24)
		cell.text = Game.pick(entry.name) if known else Game.t("unknown")
		cell.clip_text = true
		cell.alignment = HORIZONTAL_ALIGNMENT_LEFT
		if not known:
			cell.add_theme_color_override("icon_normal_color", Color(INK, 1.0))
			cell.add_theme_color_override("icon_hover_color", Color(INK, 1.0))
		cell.pressed.connect(func():
			if known:
				var record: Dictionary = Game.dex[entry.id]
				var parts := [Game.pick(entry.dex), Game.t("caught_count", {"n": record.count})]
				if entry.kind != "relic":
					parts.append(Game.t("best_size", {"n": record.best_cm}))
				detail.text = "  ".join(parts)
			else:
				detail.text = Game.t("unknown"))
		grid.add_child(cell)
	box.add_child(detail)
	var close := _button(Game.t("close"))
	close.size_flags_horizontal = Control.SIZE_SHRINK_END
	close.pressed.connect(func():
		close_overlay()
		panel_closed.emit())
	box.add_child(close)
