class_name GameUI
extends CanvasLayer
## 画面の上のもの。RPG の窓のような見た目で、場面ごとに出すものを変える。
## - 水の上：持ち物の窓（コイン・最深）、時間帯、案内の窓、えらぶ窓（投げる・港のお店・図鑑）、力をためる輪
## - 海の中：左に深さの目盛り、右上に深さとゾーン、丸いボタン（あげる・巻く）、ゾーンに入ったときの見出し
## - 食いつき：「いまだ！」の帯が横切る
## - 引き上げ：上に相手の窓（名前と魚の力・ようす）、下に糸のはりのメーター
## - 結果・お店・図鑑：うしろをぼかして、窓を重ねる（結果では魚を立体にして回す）
## 絵はすべて画面の大きさ（480×270）のドットの単位で置く。

signal menu_opened
signal cast_pressed
signal cast_released
signal shop_opened
signal dex_opened
signal reel_button(down: bool)
## 「はやく」：入れると、上下に速く動く（キーボードでは Ctrl を押しながら）。
signal fast_toggled(on: bool)
signal surface_pressed
signal result_closed
signal panel_closed
signal sail_opened
signal sail_chosen(area_id: String)

const W := 480
const H := 270

var menu_button: Button
var root: Control
var status_win: Widgets.Win
var coin_label: Label
var best_label: Label
var clock_win: Widgets.Win
var msg_win: Widgets.Win
var msg_label: Label
var cmd_win: Widgets.Win
var cmd: Widgets.Menu
var depth_label: Label
var unit_label: Label
var zone_label: Label
var meter: Control
var hint_pill: Control
var hint_label: Label
var up_btn: Widgets.Round
var reel_btn: Widgets.Round
var fast_btn: Widgets.Round
## 水温（℃）。
var temp_label: Label
var _temp := 20.0
var foe_win: Widgets.Win
var foe_name: Label
var foe_bar: Widgets.Bar
var foe_msg: Label
var gauge: Control
var power_ring: Control
var cutin: Control
var banner: Control
var toast_win: Widgets.Win
var toast_label: Label
var overlay: Control

var current := ""
var panel := ""
var tension := 0.0
var shown_tension := 0.0
var stamina := 1.0
var power := -1.0
var depth := 0.0
var reach := 40.0
var fish_depth := -1.0
var floor_m := -1.0
var map: Control
var map_x := 0.0
var _dex_page := 2
var _dex_list: Array = []
var _dex_tabs: Array = []
var _dex_grid: GridContainer
## 合わせの輪。
var ring: Control
var ring_on := false
var ring_center := Vector2(240, 110)
var ring_from := 0.0
var ring_size := 60.0
var ring_angle := 0.0
var ring_hits := Vector2i(1, 1)
var _ring_trail: Array[float] = []
var _ring_pop := ""
var _ring_pop_t := -1.0
var _ring_pop_color := Color.WHITE
var hits_pips: Control
## 派手な演出（火花・衝撃の輪・紙吹雪・コイン・大きな字）。いちばん上の層。
var fx: Control
var particles: Array[Dictionary] = []
var _ui_shake := 0.0
var _coin_frames: SpriteFrames
var _place_name := ""
var _toast_time := 0.0
var _hint_time := 0.0
var _cut_t := -1.0
var _banner_t := -1.0
var _banner_text := ""
var _banner_sub := ""
var _clock := 0.0
var _msg_key := ""
var _lock := 0.0
## 開いている窓の中の操作（お店・図鑑・結果）。
var _panel_menu: Widgets.Menu
var _dex_index := 0
var _dex_cells: Array = []
var _dex_show: Callable
var _shop_show: Callable
## お店のつまみ：fishing（釣り道具）か sub（潜水艇の強化）。
var _shop_tab := "fishing"


func _ready() -> void:
	layer = 10
	var theme := Theme.new()
	theme.default_font = Widgets.font()
	theme.default_font_size = 16
	theme.set_color("font_color", "Label", Widgets.TEXT)
	root = Control.new()
	root.size = Vector2(W, H)
	root.theme = theme
	root.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(root)

	_make_surface_hud()
	for window in [status_win, clock_win, msg_win, cmd_win]:
		Widgets.brighten(window)
	_make_dive_hud()
	_make_fight_hud()
	_make_effects()

	overlay = Control.new()
	overlay.size = Vector2(W, H)
	overlay.mouse_filter = Control.MOUSE_FILTER_IGNORE
	root.add_child(overlay)

	fx = Control.new()
	fx.size = Vector2(W, H)
	fx.mouse_filter = Control.MOUSE_FILTER_IGNORE
	fx.draw.connect(_draw_fx)
	root.add_child(fx)
	_coin_frames = Sheet.frames("coin")

	Game.changed.connect(refresh)
	refresh()
	mode("surface")


# 作る ------------------------------------------------------------------------

func _make_surface_hud() -> void:
	menu_button = Button.new()
	menu_button.text = "≡ " + Game.t("menu_return")
	menu_button.position = Vector2(145, 8)
	menu_button.size = Vector2(90, 23)
	menu_button.add_theme_font_size_override("font_size", 12)
	menu_button.add_theme_color_override("font_color", Widgets.SUB)
	menu_button.add_theme_stylebox_override("normal", Widgets.rounded(Rect2(), 4, Color(Widgets.INK, 0.65), 1, Color(Widgets.TEAL, 0.25)))
	menu_button.add_theme_stylebox_override("hover", Widgets.rounded(Rect2(), 4, Widgets.FILL_TOP, 1, Widgets.TEAL))
	menu_button.pressed.connect(func(): menu_opened.emit())
	root.add_child(menu_button)
	status_win = Widgets.Win.new(Vector4(9, 5, 11, 6))
	status_win.position = Vector2(8, 8)
	root.add_child(status_win)
	var col := VBoxContainer.new()
	col.add_theme_constant_override("separation", 0)
	status_win.add_child(col)
	var row := HBoxContainer.new()
	row.add_theme_constant_override("separation", 5)
	col.add_child(row)
	var coin := TextureRect.new()
	coin.texture = Sheet.still("coin")
	coin.custom_minimum_size = Vector2(8, 16)
	coin.stretch_mode = TextureRect.STRETCH_KEEP_CENTERED
	row.add_child(coin)
	coin_label = Widgets.label("0", Widgets.GOLD)
	coin_label.custom_minimum_size = Vector2(56, 0)
	row.add_child(coin_label)
	best_label = Widgets.label("", Widgets.SUB)
	col.add_child(best_label)

	clock_win = Widgets.Win.new(Vector4(9, 4, 12, 5))
	root.add_child(clock_win)
	var clock_row := HBoxContainer.new()
	clock_row.add_theme_constant_override("separation", 4)
	clock_win.add_child(clock_row)
	var icon := Control.new()
	icon.name = "Icon"
	icon.custom_minimum_size = Vector2(18, 16)
	icon.draw.connect(_draw_clock_icon.bind(icon))
	clock_row.add_child(icon)
	var clock_text := Widgets.label("", Widgets.TEXT)
	clock_text.name = "Text"
	clock_row.add_child(clock_text)

	msg_win = Widgets.Win.new(Vector4(12, 8, 12, 8))
	msg_win.custom_minimum_size = Vector2(W - 16 - 130 - 6, 52)
	_place(msg_win, func(s): return Vector2(8, H - 8 - s.y))
	msg_win.mouse_filter = Control.MOUSE_FILTER_IGNORE
	root.add_child(msg_win)
	msg_label = Widgets.label("", Widgets.TEXT)
	msg_label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	msg_label.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	msg_win.add_child(msg_label)

	cmd_win = Widgets.Win.new(Vector4(6, 7, 8, 7))
	cmd_win.custom_minimum_size = Vector2(130, 0)
	root.add_child(cmd_win)
	cmd = Widgets.Menu.new()
	cmd_win.add_child(cmd)
	var cast := cmd.add(Game.t("cast"))
	cast.button_down.connect(func(): cast_pressed.emit())
	cast.button_up.connect(func(): cast_released.emit())
	cmd.add(Game.t("sail"))
	cmd.add(Game.t("port"))
	cmd.add(Game.t("dex"))
	cmd.chosen.connect(func(i):
		if i == 1:
			sail_opened.emit()
		elif i == 2:
			shop_opened.emit()
		elif i == 3:
			dex_opened.emit())
	_place(cmd_win, func(s): return Vector2(W - 8 - s.x, H - 8 - s.y))

	power_ring = Control.new()
	power_ring.size = Vector2(48, 48)
	power_ring.mouse_filter = Control.MOUSE_FILTER_IGNORE
	power_ring.draw.connect(_draw_power)
	root.add_child(power_ring)


func _make_dive_hud() -> void:
	meter = Control.new()
	meter.position = Vector2(8, 34)
	meter.size = Vector2(60, 168)
	meter.mouse_filter = Control.MOUSE_FILTER_IGNORE
	meter.draw.connect(_draw_meter)
	root.add_child(meter)

	depth_label = Widgets.outlined("", Widgets.TEXT, 32, 6)
	depth_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	depth_label.position = Vector2(W - 186, 2)
	depth_label.size = Vector2(160, 32)
	root.add_child(depth_label)
	unit_label = Widgets.outlined("m", Widgets.SUB, 16, 4)
	unit_label.position = Vector2(W - 22, 14)
	root.add_child(unit_label)
	zone_label = Widgets.outlined("", Widgets.TEAL, 16, 4)
	zone_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	zone_label.position = Vector2(W - 168, 34)
	zone_label.size = Vector2(160, 16)
	root.add_child(zone_label)

	map = Control.new()
	map.position = Vector2(140, 6)
	map.size = Vector2(200, 30)
	map.mouse_filter = Control.MOUSE_FILTER_IGNORE
	map.draw.connect(_draw_map)
	root.add_child(map)

	hint_pill = Control.new()
	hint_pill.mouse_filter = Control.MOUSE_FILTER_IGNORE
	hint_pill.draw.connect(func():
		var r := Rect2(Vector2.ZERO, hint_pill.size)
		hint_pill.draw_style_box(Widgets.rounded(r, 9, Color(Widgets.INK, 0.62), 1, Color(Widgets.EDGE, 0.25)), r))
	root.add_child(hint_pill)
	hint_label = Widgets.label("", Widgets.TEXT)
	hint_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	hint_pill.add_child(hint_label)

	up_btn = Widgets.Round.new(Game.t("surface"), 26, Widgets.TEAL)
	up_btn.position = Vector2(10, H - 10 - up_btn.size.y)
	up_btn.pressed.connect(func(): surface_pressed.emit())
	root.add_child(up_btn)
	reel_btn = Widgets.Round.new(Game.t("reel_up"), 28, Widgets.GOLD, "↑")
	reel_btn.position = Vector2(W - 12 - reel_btn.size.x, H - 12 - reel_btn.size.y)
	reel_btn.button_down.connect(func(): reel_button.emit(true))
	reel_btn.button_up.connect(func(): reel_button.emit(false))
	root.add_child(reel_btn)
	fast_btn = Widgets.Round.new(Game.t("fast_button"), 21, Widgets.TEAL, "Ctrl")
	fast_btn.toggle_mode = true
	fast_btn.position = Vector2(W - 12 - reel_btn.size.x / 2.0 - fast_btn.size.x / 2.0, reel_btn.position.y - fast_btn.size.y - 16)
	fast_btn.toggled.connect(func(on):
		fast_btn.queue_redraw()
		fast_toggled.emit(on))
	root.add_child(fast_btn)
	temp_label = Widgets.outlined("", Widgets.TEXT, 16, 4)
	temp_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	temp_label.position = Vector2(W - 168, 50)
	temp_label.size = Vector2(160, 16)
	root.add_child(temp_label)


func _make_fight_hud() -> void:
	foe_win = Widgets.Win.new(Vector4(12, 6, 12, 7))
	foe_win.custom_minimum_size = Vector2(250, 0)
	foe_win.position = Vector2((W - 250) / 2.0, 8)
	foe_win.mouse_filter = Control.MOUSE_FILTER_IGNORE
	root.add_child(foe_win)
	var col := VBoxContainer.new()
	col.add_theme_constant_override("separation", 3)
	foe_win.add_child(col)
	var top := HBoxContainer.new()
	col.add_child(top)
	foe_name = Widgets.label("", Widgets.TEXT)
	foe_name.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	top.add_child(foe_name)
	# 合わせる回数（◆ が残り、◇ がすんだもの）。
	hits_pips = Control.new()
	hits_pips.custom_minimum_size = Vector2(80, 16)
	hits_pips.draw.connect(func():
		var n := ring_hits.y
		for i in n:
			var p := Vector2(hits_pips.size.x - 6 - (n - 1 - i) * 10, 8)
			if i < n - ring_hits.x:
				Widgets.diamond(hits_pips, p, 3.5, Color(Widgets.SUB, 0.6))
			else:
				Widgets.diamond(hits_pips, p, 4.0, Widgets.GOLD)
				Widgets.diamond(hits_pips, p + Vector2(-1, -1), 1.2, Color(1, 1, 1, 0.8)))
	top.add_child(hits_pips)
	foe_bar = Widgets.Bar.new()
	foe_bar.custom_minimum_size = Vector2(0, 6)
	col.add_child(foe_bar)
	foe_msg = Widgets.label("", Widgets.GOLD)
	col.add_child(foe_msg)

	gauge = Control.new()
	gauge.size = Vector2(136, 70)
	gauge.position = Vector2((W - 136) / 2.0, H - 70 - 2)
	gauge.mouse_filter = Control.MOUSE_FILTER_IGNORE
	gauge.draw.connect(_draw_gauge)
	root.add_child(gauge)


func _make_effects() -> void:
	banner = Control.new()
	banner.size = Vector2(W, 60)
	banner.position = Vector2(0, 126)
	banner.mouse_filter = Control.MOUSE_FILTER_IGNORE
	banner.draw.connect(_draw_banner)
	root.add_child(banner)

	toast_win = Widgets.Win.new(Vector4(14, 6, 14, 7))
	toast_win.mouse_filter = Control.MOUSE_FILTER_IGNORE
	toast_win.visible = false
	root.add_child(toast_win)
	toast_label = Widgets.label("", Widgets.TEXT)
	toast_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	toast_win.add_child(toast_label)
	_place(toast_win, func(s): return Vector2(roundf((W - s.x) / 2.0), 64.0 if current in ["dive", "reel"] else 96.0))

	ring = Control.new()
	ring.size = Vector2(W, H)
	ring.mouse_filter = Control.MOUSE_FILTER_IGNORE
	ring.draw.connect(_draw_ring)
	root.add_child(ring)

	cutin = Control.new()
	cutin.size = Vector2(W, H)
	cutin.mouse_filter = Control.MOUSE_FILTER_IGNORE
	cutin.draw.connect(_draw_cutin)
	cutin.visible = false
	root.add_child(cutin)


## 窓の大きさが決まってから置く（中身で大きさが変わるたびにも置き直す）。
func _place(win: Control, at: Callable) -> void:
	var put := _position_window.bind(win, at)
	win.resized.connect(put)
	put.call_deferred()


func _position_window(win: Control, at: Callable) -> void:
	if is_instance_valid(win):
		win.position = at.call(win.size)


func refresh() -> void:
	coin_label.text = str(Game.coins)
	best_label.text = Game.t("best_short", {"n": Game.best_depth})
	reach = Game.stat("reel")
	meter.queue_redraw()


## 時間帯（右上）。main が決める。
func set_time(time_of_day: String) -> void:
	var text: Label = clock_win.find_child("Text", true, false)
	var parts := [Game.t("season_" + Game.season()), Game.t("time_" + time_of_day)]
	if time_of_day == "night":
		parts.append(Game.t("moon_" + Game.moon()))
	text.text = "・".join(parts)
	clock_win.set_meta("time", time_of_day)
	clock_win.find_child("Icon", true, false).queue_redraw()
	_place(clock_win, func(s): return Vector2(W - 8 - s.x, 8))


## 画面の場面：surface（水の上）・dive（潜る）・reel（引き上げる）・none（結果など）。
func mode(name: String) -> void:
	var was := current
	current = name
	var surface := name == "surface"
	var under := name in ["dive", "reel"]
	menu_button.visible = surface
	status_win.visible = surface or name in ["charge", "sail"]
	clock_win.visible = surface or name in ["charge", "sail"]
	msg_win.visible = surface or name == "sail"
	cmd_win.visible = surface
	meter.visible = under
	map.visible = name in ["dive", "sail"]
	depth_label.visible = under
	unit_label.visible = under
	zone_label.visible = under
	up_btn.visible = name == "dive"
	fast_btn.visible = name == "dive"
	temp_label.visible = under
	reel_btn.visible = under
	reel_btn.key_hint = "↑" if name == "dive" else "Space"
	reel_btn.queue_redraw()
	foe_win.visible = name == "reel"
	gauge.visible = name == "reel"
	power_ring.visible = false
	cutin.visible = false
	_cut_t = -1.0
	hint_pill.visible = false
	match name:
		"surface":
			if was != "surface":
				status_win.open()
				clock_win.open(0.04)
				msg_win.open(0.06)
				cmd_win.open(0.1)
			cmd.select(0)
			_say(Game.t("hold_to_cast") if _place_name == "" else Game.t("here_cast", {"area": _place_name}))
		"sail":
			_say(Game.t("sailing"))
		"dive":
			_hint(Game.t("steer_hint"))
			fish_depth = -1.0
		"reel":
			_hint(Game.t("reel_hint"), 148.0)
			foe_win.open()
			_msg_key = ""
			foe_msg.text = ""


func _say(text: String) -> void:
	msg_label.text = text
	_typewrite(msg_label)


func _typewrite(label: Label, cps := 45.0) -> void:
	label.visible_ratio = 0.0
	var tween := label.create_tween()
	tween.tween_property(label, "visible_ratio", 1.0, maxf(0.15, label.text.length() / cps))


## 案内（しばらくして消える）。長い文は「／」「。」で2行に分ける。
## y を決めなければ、画面の下（ボタンのあいだ）に置く。
func _hint(text: String, y := -1.0) -> void:
	var lines := text.replace(" ／ ", "\n").replace(" / ", "\n").replace("。", "\n").replace(". ", ".\n").strip_edges().split("\n")
	hint_label.text = "\n".join(lines)
	var width := 0.0
	for line in lines:
		width = maxf(width, Widgets.font().get_string_size(line.strip_edges(), HORIZONTAL_ALIGNMENT_LEFT, -1, 16).x)
	width += 24
	var line_h := Widgets.font().get_height(16) + 2.0
	hint_pill.size = Vector2(width, 8 + line_h * lines.size())
	if y < 0.0:
		y = H - 10 - hint_pill.size.y
	hint_pill.position = Vector2(roundf((W - width) / 2.0), y)
	hint_label.size = hint_pill.size
	hint_label.position = Vector2(0, 3)
	hint_label.add_theme_constant_override("line_spacing", 2)
	hint_pill.visible = true
	hint_pill.modulate.a = 1.0
	_hint_time = 5.0


## えらぶ窓（水の上）で、いまえらばれているもの（0 = 投げる）。
func surface_index() -> int:
	return cmd.index


func activate_surface() -> void:
	cmd.activate()


func set_depth(depth_m: float) -> void:
	depth = maxf(0.0, depth_m)
	depth_label.text = "%d" % int(depth)
	zone_label.text = Game.pick(Game.zone_at(depth_m).name)
	meter.queue_redraw()


## 水温（℃）。熱いほど、赤く、ふるえる。
func set_temp(celsius: float) -> void:
	_temp = celsius
	temp_label.text = Game.t("water_temp", {"t": int(roundf(celsius))})
	var color := Widgets.TEAL
	if celsius >= 60.0:
		color = Widgets.RED if int(_clock * 6.0) % 2 == 0 else Widgets.GOLD
	elif celsius >= 30.0:
		color = Widgets.RED
	elif celsius >= 22.0:
		color = Widgets.GOLD
	elif celsius >= 12.0:
		color = Widgets.TEXT
	temp_label.add_theme_color_override("font_color", color)
	temp_label.position = Vector2(W - 168, 50) + (Vector2(randf_range(-1, 1), randf_range(-0.6, 0.6)) if celsius >= 60.0 else Vector2.ZERO)


## 船のいる場所の名前（水の上の案内に出す）。
func set_spot(area: Dictionary) -> void:
	_place_name = Game.pick(area.name)


## 合わせの輪を出す・動かす・消す。center は画面の上の、ルアーの位置。
func set_ring(on: bool, center := Vector2.ZERO, from := 0.0, size := 60.0, angle := 0.0, left := 1, needed := 1) -> void:
	if on and not ring_on:
		_ring_trail.clear()
	ring_on = on
	if on:
		# 輪は画面の真ん中あたり（上の相手の窓と、下のメーターのあいだ）。
		ring_center = Vector2(W / 2.0, 136.0)
		hint_pill.visible = false
		ring_from = from
		ring_size = size
		ring_angle = angle
		ring_hits = Vector2i(left, needed)
		_ring_trail.push_front(angle)
		if _ring_trail.size() > 7:
			_ring_trail.pop_back()
	ring.queue_redraw()


## 合わせの結果の字（パーフェクト・ナイス・ミス）。
func ring_result(quality: int) -> void:
	_ring_pop = Game.t(["ring_miss", "ring_good", "ring_perfect"][quality])
	_ring_pop_color = [Widgets.RED, Widgets.TEXT, Widgets.GOLD][quality]
	_ring_pop_t = 0.0
	_msg_key = ""


func set_hits(left: int, needed: int) -> void:
	ring_hits = Vector2i(left, needed)
	hits_pips.queue_redraw()


## 横の位置（船からの距離 m）と、そこの海の底の深さ（m）。
func set_place(x_m: float, floor_depth: float) -> void:
	map_x = x_m
	floor_m = floor_depth
	map.queue_redraw()
	meter.queue_redraw()


## 力をためる輪。at は画面の上の、釣り人の位置。
func set_power(value: float, at := Vector2(-1, -1)) -> void:
	power = value
	power_ring.visible = value >= 0.0
	if at.x >= 0.0:
		power_ring.position = (at - power_ring.size / 2.0).round()
	power_ring.queue_redraw()


## やりとりの相手。名前は図鑑にあれば出し、なければ ？？？。
func set_foe(entry: Dictionary) -> void:
	var known: bool = Game.dex.has(entry.id)
	foe_name.text = Game.pick(entry.name) if known else Game.t("unknown")
	foe_bar.trail = 1.0
	foe_bar.set_value(1.0)
	foe_msg.text = Game.t("fight_start", {"name": foe_name.text})
	_typewrite(foe_msg)


## 相手のようす（暴れている・弱ってきた・糸がきしむ…）。同じ知らせは、くり返さない。
func fight_note(key: String) -> void:
	if key == _msg_key:
		return
	_msg_key = key
	foe_msg.add_theme_color_override("font_color", Widgets.RED if key in ["danger", "rage"] else (Widgets.SUB if key == "slack_warn" else Widgets.GOLD))
	foe_msg.text = Game.t(key, {"name": foe_name.text})
	_typewrite(foe_msg, 60.0)


func set_fight(t: float, s: float) -> void:
	tension = t
	stamina = s
	foe_bar.set_value(s)
	gauge.queue_redraw()


func show_bite(on: bool) -> void:
	cutin.visible = on
	_cut_t = 0.0 if on else -1.0
	if on:
		hint_pill.visible = false


func toast(text: String, seconds := 2.2) -> void:
	toast_label.text = text
	toast_win.visible = true
	toast_win.reset_size()
	toast_win.position = Vector2(roundf((W - toast_win.size.x) / 2.0), 64.0 if current in ["dive", "reel"] else 96.0)
	toast_win.open()
	_toast_time = seconds


## ゾーンに入ったときの見出し。
func zone_banner(title: String, sub: String) -> void:
	_banner_text = title
	_banner_sub = sub
	_banner_t = 0.0


func _process(dt: float) -> void:
	_clock += dt
	_update_fx(dt)
	_lock = maxf(0.0, _lock - dt)
	if _toast_time > 0.0:
		_toast_time -= dt
		toast_win.modulate.a = clampf(_toast_time / 0.4, 0.0, 1.0)
		if _toast_time <= 0.0:
			toast_win.visible = false
	if _hint_time > 0.0:
		_hint_time -= dt
		hint_pill.modulate.a = clampf(_hint_time / 0.8, 0.0, 1.0)
		if _hint_time <= 0.0:
			hint_pill.visible = false
	if _cut_t >= 0.0:
		_cut_t += dt
		cutin.queue_redraw()
	if _banner_t >= 0.0:
		_banner_t += dt
		banner.queue_redraw()
		if _banner_t > 3.2:
			_banner_t = -1.0
	if _ring_pop_t >= 0.0:
		_ring_pop_t += dt
		ring.queue_redraw()
		if _ring_pop_t > 0.9:
			_ring_pop_t = -1.0
	if gauge.visible:
		shown_tension = lerpf(shown_tension, tension, minf(1.0, dt * 14.0))
		var danger := tension > ReelModel.DANGER
		gauge.position = Vector2((W - 136) / 2.0, H - 70 - 2) + (Vector2(randf_range(-1, 1), randf_range(-1, 1)) * 1.5 if danger else Vector2.ZERO)
		gauge.queue_redraw()
	if power_ring.visible:
		power_ring.queue_redraw()


# 描く ------------------------------------------------------------------------

func _draw_clock_icon(icon: Control) -> void:
	var c := Vector2(9, 8)
	var time_of_day: String = clock_win.get_meta("time", "day")
	if time_of_day == "night":
		icon.draw_circle(c, 5.5, Color("#f0e8c0"))
		icon.draw_circle(c + Vector2(2.5, -1.5), 4.6, Widgets.FILL_BOTTOM)
	else:
		var color: Color = {"morning": Color("#ffc08a"), "day": Color("#ffe066"), "evening": Color("#ff8a50")}[time_of_day]
		for i in 8:
			var a := i * TAU / 8.0
			icon.draw_line(c + Vector2.from_angle(a) * 6.0, c + Vector2.from_angle(a) * 8.0, color, 1.2, true)
		icon.draw_circle(c, 4.5, color)


func _draw_power() -> void:
	if power < 0.0:
		return
	var c := power_ring.size / 2.0
	var r := 15.0
	var from := PI * 0.75
	var span := PI * 1.5
	power_ring.draw_circle(c, r + 5, Color(Widgets.INK, 0.6))
	power_ring.draw_arc(c, r, from, from + span, 40, Color(Widgets.SLACK, 0.7), 5.0, true)
	var steps := int(maxf(2.0, 40.0 * power))
	var prev := c + Vector2.from_angle(from) * r
	for i in range(1, steps + 1):
		var u := float(i) / steps * power
		var p := c + Vector2.from_angle(from + span * u) * r
		power_ring.draw_line(prev, p, Widgets.GOLD.lerp(Widgets.RED, u), 5.0, true)
		prev = p
	power_ring.draw_arc(c, r + 3, 0, TAU, 40, Color(Widgets.EDGE, 0.7), 1.0, true)
	if power > 0.95:
		power_ring.draw_arc(c, r + 5 + sin(_clock * 30.0), 0, TAU, 40, Color(1, 1, 1, 0.8), 1.5, true)
	var f := Widgets.font()
	var t := "%d" % int(power * 100.0)
	var w := f.get_string_size(t, HORIZONTAL_ALIGNMENT_LEFT, -1, 16).x
	power_ring.draw_string_outline(f, c + Vector2(-w / 2.0, 6), t, HORIZONTAL_ALIGNMENT_LEFT, -1, 16, 4, Widgets.INK)
	power_ring.draw_string(f, c + Vector2(-w / 2.0, 6), t, HORIZONTAL_ALIGNMENT_LEFT, -1, 16, Widgets.GOLD.lerp(Widgets.RED, power))


## 海の地図（横）：場所の色の帯、海図がない所の錠、船、ルアー。行っていない所は暗い。
func _draw_map() -> void:
	var ends := Game.world_ends()
	var bar := Rect2(0, 4, map.size.x, 8)
	var to_x := func(m: float) -> float: return bar.position.x + bar.size.x * (m - ends.x) / (ends.y - ends.x)
	map.draw_style_box(Widgets.rounded(bar.grow(2), 4, Color(Widgets.INK, 0.75), 1, Color(Widgets.EDGE, 0.55)), bar.grow(2))
	for area in Game.areas:
		var x0: float = to_x.call(float(area.from))
		var x1: float = to_x.call(float(area.to))
		var seen: bool = Game.seen_areas.has(area.id)
		var c := Color(area.tint)
		map.draw_rect(Rect2(x0, bar.position.y, x1 - x0, bar.size.y), c.darkened(0.25) if seen else Color(c.darkened(0.75), 0.9))
	for area in Game.areas:
		var x0: float = to_x.call(float(area.from))
		if area != Game.areas[0]:
			map.draw_line(Vector2(x0, bar.position.y), Vector2(x0, bar.end.y), Color(Widgets.INK, 0.8), 1.0)
		if not Game.area_open(area):
			var cx: float = (x0 + to_x.call(float(area.to))) / 2.0
			map.draw_rect(Rect2(cx - 2.5, bar.position.y + 3, 5, 4), Widgets.SUB)
			map.draw_arc(Vector2(cx, bar.position.y + 3), 1.8, PI, TAU, 8, Widgets.SUB, 1.0, true)
	# 船。
	var bx: float = to_x.call(0.0)
	map.draw_colored_polygon(PackedVector2Array([Vector2(bx - 3, 1), Vector2(bx + 3, 1), Vector2(bx + 2, 3), Vector2(bx - 2, 3)]), Widgets.TEXT)
	# ルアー。
	var lx: float = to_x.call(clampf(map_x, ends.x, ends.y))
	map.draw_colored_polygon(PackedVector2Array([Vector2(lx, bar.end.y + 1), Vector2(lx - 3, bar.end.y + 6), Vector2(lx + 3, bar.end.y + 6)]), Widgets.GOLD)
	var f := Widgets.font()
	var d := int(absf(map_x))
	var t := Game.t("x_dist", {"d": d, "dir": Game.t("east" if map_x >= 0.0 else "west")}) if d > 0 else ""
	if t != "":
		var tw := f.get_string_size(t, HORIZONTAL_ALIGNMENT_LEFT, -1, 16).x
		var tx := clampf(lx - tw / 2.0, 0.0, map.size.x - tw)
		map.draw_string_outline(f, Vector2(tx, bar.end.y + 20), t, HORIZONTAL_ALIGNMENT_LEFT, -1, 16, 4, Widgets.INK)
		map.draw_string(f, Vector2(tx, bar.end.y + 20), t, HORIZONTAL_ALIGNMENT_LEFT, -1, 16, Widgets.SUB)


## 深さの目盛り：ゾーンの色の帯、とどく深さ（赤い線）、最深（金の印）、いまの深さ（▶ と数字）。
func _draw_meter() -> void:
	var rail := Rect2(6, 4, 6, meter.size.y - 8)
	var span := maxf(minf(reach, maxf(floor_m, depth) * 1.3 + 10.0) if floor_m > 0.0 else reach, maxf(depth, fish_depth)) * 1.08
	var to_y := func(m: float) -> float: return rail.position.y + rail.size.y * clampf(m / span, 0.0, 1.0)
	meter.draw_style_box(Widgets.rounded(rail.grow(2), 4, Color(Widgets.INK, 0.7), 1, Color(Widgets.EDGE, 0.55)), rail.grow(2))
	for zone in Game.zones:
		var y0: float = to_y.call(float(zone.from))
		var y1: float = to_y.call(float(zone.to))
		if y1 <= y0:
			continue
		Widgets.vgradient(meter, Rect2(rail.position.x, y0, rail.size.x, y1 - y0), Color(zone.top), Color(zone.bottom))
	# 10 m ごとの目盛り。
	var step := 10.0 if span < 120.0 else 25.0
	var m := 0.0
	while m <= span:
		var y: float = to_y.call(m)
		meter.draw_line(Vector2(rail.end.x + 2, y), Vector2(rail.end.x + 4, y), Color(Widgets.EDGE, 0.5), 1.0)
		m += step
	# 海の底（ここより下は地面）。
	if floor_m > 0.0 and floor_m < span:
		var fy: float = to_y.call(floor_m)
		meter.draw_rect(Rect2(rail.position.x, fy, rail.size.x, rail.end.y - fy), Color("#5a3a24"))
		meter.draw_line(Vector2(rail.position.x - 2, fy), Vector2(rail.end.x + 2, fy), Color("#c8a878"), 1.0)
	# とどく深さ。
	var ry: float = to_y.call(reach)
	meter.draw_line(Vector2(rail.position.x - 3, ry), Vector2(rail.end.x + 6, ry), Widgets.RED, 1.5, true)
	# 最深。
	var by: float = to_y.call(float(Game.best_depth))
	Widgets.diamond(meter, Vector2(rail.position.x - 3, by), 2.0, Widgets.GOLD)
	# いまの深さ：▶ と、数字の札。
	var y_now: float = to_y.call(depth)
	var x := rail.end.x + 4
	meter.draw_colored_polygon(PackedVector2Array([Vector2(x, y_now), Vector2(x + 6, y_now - 4), Vector2(x + 6, y_now + 4)]), Widgets.GOLD)
	var f := Widgets.font()
	var t := "%d" % int(depth)
	var tw := f.get_string_size(t, HORIZONTAL_ALIGNMENT_LEFT, -1, 16).x
	var tag := Rect2(x + 6, y_now - 8, tw + 8, 16)
	meter.draw_style_box(Widgets.rounded(tag, 3, Color(Widgets.INK, 0.85), 1, Widgets.GOLD), tag)
	meter.draw_string(f, Vector2(tag.position.x + 4, tag.end.y - 3), t, HORIZONTAL_ALIGNMENT_LEFT, -1, 16, Widgets.GOLD)


## 糸のはりのメーター（半円）：左がたるみ、真ん中がちょうどよい、右が危ない。針がふるえる。
func _draw_gauge() -> void:
	var c := Vector2(gauge.size.x / 2.0, gauge.size.y - 8)
	var r := 50.0
	var to_a := func(t: float) -> float: return PI + PI * clampf(t / 1.25, 0.0, 1.0)
	var danger := tension > ReelModel.DANGER
	# 台（半円の窓）。
	var pts := PackedVector2Array()
	for i in 33:
		pts.append(c + Vector2.from_angle(PI + PI * i / 32.0) * (r + 9))
	pts.append(c + Vector2(r + 9, 8))
	pts.append(c + Vector2(-r - 9, 8))
	gauge.draw_colored_polygon(pts, Color(Widgets.FILL_BOTTOM, 0.9))
	var outline := pts.duplicate()
	outline.append(pts[0])
	gauge.draw_polyline(outline, Widgets.EDGE, 1.0, true)
	# 色の帯。
	var bands := [[0.0, ReelModel.SLACK, Widgets.SLACK], [ReelModel.SLACK, 0.8, Widgets.GREEN], [0.8, ReelModel.DANGER, Widgets.GOLD], [ReelModel.DANGER, 1.25, Widgets.RED]]
	for b in bands:
		var a0: float = to_a.call(b[0])
		var a1: float = to_a.call(b[1])
		var color: Color = b[2]
		if b[2] == Widgets.RED and danger:
			color = color.lerp(Color.WHITE, 0.4 + 0.4 * sin(_clock * 30.0))
		gauge.draw_arc(c, r, a0, a1, 16, Color(color, 0.95), 6.0, true)
	for i in 11:
		var a := PI + PI * i / 10.0
		gauge.draw_line(c + Vector2.from_angle(a) * (r - 8), c + Vector2.from_angle(a) * (r - 5), Color(Widgets.EDGE, 0.6), 1.0, true)
	# 針。
	var a: float = to_a.call(shown_tension) + (randf_range(-0.04, 0.04) if danger else 0.0)
	var tip := c + Vector2.from_angle(a) * (r - 2)
	gauge.draw_line(c, tip, Widgets.INK, 4.0, true)
	gauge.draw_line(c, tip, Widgets.RED if danger else Widgets.TEXT, 2.0, true)
	gauge.draw_circle(c, 4.0, Widgets.GOLD)
	gauge.draw_circle(c, 1.6, Widgets.INK)
	var f := Widgets.font()
	var t := Game.t("tension_long")
	var w := f.get_string_size(t, HORIZONTAL_ALIGNMENT_LEFT, -1, 16).x
	gauge.draw_string(f, c + Vector2(-w / 2.0, -10), t, HORIZONTAL_ALIGNMENT_LEFT, -1, 16, Widgets.SUB)
	if danger:
		gauge.draw_arc(c, r + 9 + 2.0 * sin(_clock * 20.0), PI, TAU, 32, Color(Widgets.RED, 0.6), 2.0, true)


## 「いまだ！」：斜めの帯が横から入り、大きな字がはずむ。うしろに集中線。
func _draw_cutin() -> void:
	var t := _cut_t
	if t < 0.0:
		return
	var center := Vector2(W / 2.0, 118)
	# 集中線。
	var rng := RandomNumberGenerator.new()
	rng.seed = int(t * 20.0)
	for i in 28:
		var a := rng.randf() * TAU
		var r0 := rng.randf_range(110, 160)
		cutin.draw_line(center + Vector2.from_angle(a) * r0, center + Vector2.from_angle(a) * 320.0, Color(1, 1, 1, 0.22), rng.randf_range(1.0, 3.0), true)
	var slide := clampf(t / 0.14, 0.0, 1.0)
	slide = 1.0 - pow(1.0 - slide, 3.0)
	var off := (1.0 - slide) * -W
	var band := PackedVector2Array([Vector2(off - 20, 96), Vector2(off + W + 40, 88), Vector2(off + W + 20, 142), Vector2(off - 40, 150)])
	cutin.draw_colored_polygon(band, Color(Widgets.INK, 0.82))
	cutin.draw_polyline(PackedVector2Array([band[0], band[1]]), Widgets.GOLD, 2.0, true)
	cutin.draw_polyline(PackedVector2Array([band[3], band[2]]), Widgets.GOLD, 2.0, true)
	if slide < 1.0:
		return
	var text := Game.t("bite")
	var f := Widgets.font()
	var pop := 1.0 + 0.6 * exp(-(t - 0.14) * 14.0)
	var size := int(40 * pop)
	var w := f.get_string_size(text, HORIZONTAL_ALIGNMENT_LEFT, -1, size).x
	var pos := center + Vector2(-w / 2.0, size * 0.36)
	# 立体の字：下に何枚も重ねて、厚みに見せる。
	for k in range(5, 0, -1):
		cutin.draw_string(f, pos + Vector2(k * 0.6, k * 0.8), text, HORIZONTAL_ALIGNMENT_LEFT, -1, size, Widgets.GOLD_DARK.darkened(k * 0.08))
	cutin.draw_string_outline(f, pos, text, HORIZONTAL_ALIGNMENT_LEFT, -1, size, 6, Widgets.INK)
	var flicker := int(t * 12.0) % 2 == 0
	cutin.draw_string(f, pos, text, HORIZONTAL_ALIGNMENT_LEFT, -1, size, Widgets.GOLD if flicker else Color("#fff6c8"))
	var hint := Game.t("hook_hint")
	var hw := f.get_string_size(hint, HORIZONTAL_ALIGNMENT_LEFT, -1, 16).x
	cutin.draw_string_outline(f, Vector2(W / 2.0 - hw / 2.0, 168), hint, HORIZONTAL_ALIGNMENT_LEFT, -1, 16, 4, Widgets.INK)
	cutin.draw_string(f, Vector2(W / 2.0 - hw / 2.0, 168), hint, HORIZONTAL_ALIGNMENT_LEFT, -1, 16, Widgets.TEXT)


func _draw_banner() -> void:
	if _banner_t < 0.0:
		return
	var a := clampf(_banner_t / 0.4, 0.0, 1.0) * clampf((3.2 - _banner_t) / 0.6, 0.0, 1.0)
	var mid := W / 2.0
	var half := 150.0 * (0.6 + 0.4 * clampf(_banner_t / 0.5, 0.0, 1.0))
	Widgets.hgradient(banner, Rect2(mid - half, 6, half, 44), Color(Widgets.INK, 0.0), Color(Widgets.INK, 0.7 * a))
	Widgets.hgradient(banner, Rect2(mid, 6, half, 44), Color(Widgets.INK, 0.7 * a), Color(Widgets.INK, 0.0))
	Widgets.hgradient(banner, Rect2(mid - half, 6, half, 1), Color(Widgets.GOLD, 0.0), Color(Widgets.GOLD, a))
	Widgets.hgradient(banner, Rect2(mid, 6, half, 1), Color(Widgets.GOLD, a), Color(Widgets.GOLD, 0.0))
	Widgets.hgradient(banner, Rect2(mid - half, 49, half, 1), Color(Widgets.GOLD, 0.0), Color(Widgets.GOLD, a))
	Widgets.hgradient(banner, Rect2(mid, 49, half, 1), Color(Widgets.GOLD, a), Color(Widgets.GOLD, 0.0))
	var f := Widgets.font()
	var w := f.get_string_size(_banner_text, HORIZONTAL_ALIGNMENT_LEFT, -1, 32).x
	banner.draw_string_outline(f, Vector2(mid - w / 2.0, 36), _banner_text, HORIZONTAL_ALIGNMENT_LEFT, -1, 32, 6, Color(Widgets.INK, a))
	banner.draw_string(f, Vector2(mid - w / 2.0, 36), _banner_text, HORIZONTAL_ALIGNMENT_LEFT, -1, 32, Color(Widgets.TEXT, a))
	# 字の上を光が走る。
	if _banner_t < 1.4:
		var sx := mid - w / 2.0 - 20 + (w + 40) * (_banner_t / 1.4)
		Widgets.hgradient(banner, Rect2(sx - 14, 12, 14, 32), Color(1, 1, 1, 0), Color(1, 1, 1, 0.14 * a))
		Widgets.hgradient(banner, Rect2(sx, 12, 14, 32), Color(1, 1, 1, 0.14 * a), Color(1, 1, 1, 0))
	var sw := f.get_string_size(_banner_sub, HORIZONTAL_ALIGNMENT_LEFT, -1, 16).x
	banner.draw_string(f, Vector2(mid - sw / 2.0, 64), _banner_sub, HORIZONTAL_ALIGNMENT_LEFT, -1, 16, Color(Widgets.GOLD, a))


# 入力（窓の中の操作）-----------------------------------------------------------

func _unhandled_input(event: InputEvent) -> void:
	if not (event is InputEventKey or event is InputEventJoypadButton) or not event.is_pressed():
		return
	if panel != "":
		if _lock > 0.0:
			get_viewport().set_input_as_handled()
			return
		var handled := true
		if event.is_action_pressed("ui_cancel"):
			if panel == "result":
				_close_result()
			else:
				_close_panel()
		elif panel == "dex":
			if event.is_action_pressed("ui_left"):
				_dex_move(-1)
			elif event.is_action_pressed("ui_right"):
				_dex_move(1)
			elif event.is_action_pressed("ui_up"):
				_dex_move(-5)
			elif event.is_action_pressed("ui_down"):
				_dex_move(5)
			elif event.is_action_pressed("ui_accept"):
				_close_panel()
			else:
				handled = false
		elif panel == "shop" and (event.is_action_pressed("ui_left") or event.is_action_pressed("ui_right")):
			_shop_switch()
		elif _panel_menu != null:
			if event.is_action_pressed("ui_up"):
				_panel_menu.move(-1)
			elif event.is_action_pressed("ui_down"):
				_panel_menu.move(1)
			elif event.is_action_pressed("ui_accept"):
				_panel_menu.activate()
			else:
				handled = false
		if handled:
			get_viewport().set_input_as_handled()
	elif current == "surface" and cmd_win.visible:
		if event.is_action_pressed("ui_up"):
			cmd.move(-1)
			get_viewport().set_input_as_handled()
		elif event.is_action_pressed("ui_down"):
			cmd.move(1)
			get_viewport().set_input_as_handled()


# 結果・お店・図鑑 -------------------------------------------------------------

func _clear_overlay() -> void:
	for child in overlay.get_children():
		child.queue_free()
	_panel_menu = null


func _shade(alpha := 0.45, bright := false) -> void:
	var fade := panel == ""
	_clear_overlay()
	var shade := ColorRect.new()
	shade.color = Color("#c8ede7") if bright else Color(Widgets.INK, alpha)
	shade.size = Vector2(W, H)
	shade.mouse_filter = Control.MOUSE_FILTER_STOP
	overlay.add_child(shade)
	if fade:
		shade.modulate.a = 0.0
		shade.create_tween().tween_property(shade, "modulate:a", 1.0, 0.2)


func close_overlay() -> void:
	_clear_overlay()
	panel = ""


func _close_panel() -> void:
	close_overlay()
	panel_closed.emit()


func _close_result() -> void:
	close_overlay()
	result_closed.emit()


func _coin_row(text: String, size := 16) -> HBoxContainer:
	var row := HBoxContainer.new()
	row.add_theme_constant_override("separation", 5)
	var coin := TextureRect.new()
	coin.texture = Sheet.still("coin")
	coin.custom_minimum_size = Vector2(8, 16)
	coin.stretch_mode = TextureRect.STRETCH_KEEP_CENTERED
	row.add_child(coin)
	var label := Widgets.label(text, Widgets.GOLD, size)
	label.name = "Text"
	row.add_child(label)
	return row


func show_result(entry: Dictionary, length_cm: int, first: bool, price: int) -> void:
	_shade(0.35, true)
	panel = "result"
	_lock = 0.7
	var relic: bool = entry.kind == "relic"
	var item := Game.is_item(entry)
	var big: String = entry.get("size", "medium")
	# うしろの光。
	var rays := ColorRect.new()
	rays.size = Vector2(W, H)
	rays.mouse_filter = Control.MOUSE_FILTER_IGNORE
	rays.material = ShaderMaterial.new()
	rays.material.shader = load("res://scripts/fx/rays.gdshader")
	rays.material.set_shader_parameter("center", Vector2(0.5, 0.36))
	rays.material.set_shader_parameter("color", Color("#7fd8ff") if relic else Color("#ffd27a"))
	overlay.add_child(rays)
	var t0 := _clock
	rays.material.set_shader_parameter("strength", 0.0)
	var tween := rays.create_tween()
	tween.tween_method(func(v): rays.material.set_shader_parameter("strength", v), 0.0, 0.45, 0.5)
	rays.set_process(true)
	var ray_timer := Timer.new()
	ray_timer.wait_time = 1.0 / 30.0
	ray_timer.autostart = true
	ray_timer.timeout.connect(func(): rays.material.set_shader_parameter("time_s", _clock - t0))
	rays.add_child(ray_timer)
	var display := ShowcaseFX.new()
	display.celebration = true
	display.size = Vector2(360, 132)
	display.position = Vector2(60, 32)
	overlay.add_child(display)
	# 立体の魚。
	var view := VoxelView.new()
	var box: Vector2 = {"small": Vector2(150, 84), "medium": Vector2(200, 100), "large": Vector2(260, 118), "huge": Vector2(340, 124)}.get(big, Vector2(200, 100))
	view.size = box
	view.position = (Vector2(W / 2.0, 96) - box / 2.0).round()
	overlay.add_child(view)
	view.setup(entry.id)
	var sparkle := _sparkles(Vector2(W / 2.0, 96), box * 0.6)
	overlay.add_child(sparkle)
	# 見出し。
	var title_key: String = {"relic": "found", "treasure": "found_treasure", "junk": "caught_junk"}.get(entry.kind, "caught")
	var title := Widgets.outlined(Game.t(title_key), Widgets.CORAL, 32, 3)
	title.add_theme_color_override("font_outline_color", Widgets.PAPER)
	title.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	title.size = Vector2(W, 36)
	title.position = Vector2(0, 8)
	title.pivot_offset = Vector2(W / 2.0, 18)
	title.scale = Vector2(1.8, 1.8)
	title.modulate.a = 0.0
	overlay.add_child(title)
	var tt := title.create_tween().set_parallel(true)
	tt.tween_property(title, "scale", Vector2.ONE, 0.35).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)
	tt.tween_property(title, "modulate:a", 1.0, 0.2)
	var collection := Widgets.label(Game.t("dex_lead", {"n": Game.dex.size(), "m": Game.fish.size()}), Widgets.SEA_BLUE, 11)
	collection.position = Vector2(0, 44)
	collection.size = Vector2(W, 16)
	collection.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	collection.add_theme_constant_override("shadow_offset_x", 0)
	collection.add_theme_constant_override("shadow_offset_y", 0)
	overlay.add_child(collection)
	if first:
		var badge := _badge(Game.t("new_badge"))
		badge.position = Vector2(W / 2.0 + 70, 10)
		overlay.add_child(badge)
	# 下の窓：名前・大きさ・図鑑の文・売り値。
	var win := Widgets.Win.new(Vector4(14, 9, 14, 9))
	win.custom_minimum_size = Vector2(400, 0)
	overlay.add_child(win)
	var col := VBoxContainer.new()
	col.add_theme_constant_override("separation", 3)
	win.add_child(col)
	var head := HBoxContainer.new()
	col.add_child(head)
	var name := Widgets.label(Game.pick(entry.name), Widgets.TEXT)
	name.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	head.add_child(name)
	if not item:
		head.add_child(Widgets.label(Game.t("length", {"n": length_cm}), Widgets.TEAL))
	var line := ColorRect.new()
	line.color = Color(Widgets.EDGE, 0.25)
	line.custom_minimum_size = Vector2(0, 1)
	col.add_child(line)
	if first:
		var dex_text := Widgets.label(Game.pick(entry.dex), Widgets.TEXT)
		dex_text.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		dex_text.custom_minimum_size = Vector2(372, 0)
		col.add_child(dex_text)
		_typewrite(dex_text, 40.0)
	var foot := HBoxContainer.new()
	col.add_child(foot)
	var money: Control
	if relic:
		money = Widgets.label(Game.t("kept_relic"), Widgets.GOLD)
	else:
		money = _coin_row("+0")
		var money_label: Label = money.get_node("Text")
		var mt := money.create_tween()
		mt.tween_interval(0.4)
		mt.tween_method(func(v): money_label.text = "+%d" % int(v), 0.0, float(price), 0.8).set_ease(Tween.EASE_OUT).set_trans(Tween.TRANS_CUBIC)
	money.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	foot.add_child(money)
	var menu := Widgets.Menu.new()
	menu.custom_minimum_size = Vector2(110, 0)
	menu.add(Game.t("ok"))
	menu.chosen.connect(func(_i):
		if _lock <= 0.0:
			_close_result())
	foot.add_child(menu)
	_panel_menu = menu
	_place(win, func(s): return Vector2(roundf((W - s.x) / 2.0), H - 8 - s.y))
	Widgets.brighten(win)
	win.open(0.25)


## 光のつぶ（★）が、まわりできらめく。
func _sparkles(center: Vector2, spread: Vector2) -> Control:
	var c := Control.new()
	c.size = Vector2(W, H)
	c.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var rng := RandomNumberGenerator.new()
	rng.seed = 11
	var stars := []
	for i in 18:
		stars.append({"p": center + Vector2(rng.randf_range(-1, 1) * spread.x, rng.randf_range(-1, 1) * spread.y), "ph": rng.randf() * TAU, "s": rng.randf_range(1.5, 3.5)})
	c.draw.connect(func():
		for s in stars:
			var k := maxf(0.0, sin(_clock * 3.0 + s.ph))
			var r: float = s.s * k
			if r < 0.3:
				continue
			var p: Vector2 = s.p + Vector2(0, -fmod(_clock * 6.0 + s.ph * 10.0, 20.0))
			c.draw_colored_polygon(PackedVector2Array([p + Vector2(0, -r * 2), p + Vector2(r * 0.4, 0), p + Vector2(0, r * 2), p + Vector2(-r * 0.4, 0)]), Color(1, 0.95, 0.7, k))
			c.draw_colored_polygon(PackedVector2Array([p + Vector2(-r * 2, 0), p + Vector2(0, r * 0.4), p + Vector2(r * 2, 0), p + Vector2(0, -r * 0.4)]), Color(1, 0.95, 0.7, k)))
	var timer := Timer.new()
	timer.wait_time = 1.0 / 30.0
	timer.autostart = true
	timer.timeout.connect(c.queue_redraw)
	c.add_child(timer)
	return c


func _badge(text: String) -> Control:
	var c := Control.new()
	var f := Widgets.font()
	var w := f.get_string_size(text, HORIZONTAL_ALIGNMENT_LEFT, -1, 16).x + 12
	c.size = Vector2(w, 18)
	c.pivot_offset = c.size / 2.0
	c.rotation = -0.12
	c.mouse_filter = Control.MOUSE_FILTER_IGNORE
	c.draw.connect(func():
		var r := Rect2(Vector2.ZERO, c.size)
		c.draw_style_box(Widgets.rounded(r, 4, Color("#d0303a"), 1, Widgets.GOLD), r)
		c.draw_string(f, Vector2(6, 14), text, HORIZONTAL_ALIGNMENT_LEFT, -1, 16, Color.WHITE))
	c.scale = Vector2.ZERO
	var tween := c.create_tween()
	tween.tween_interval(0.3)
	tween.tween_property(c, "scale", Vector2.ONE, 0.3).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)
	return c


## 船で行く：海の地図と、行き先の一覧（海図がないところは、えらべない）。
func show_sail(here: String, message := "") -> void:
	var reopen := panel != "sail"
	_shade(0.25, true)
	panel = "sail"
	# 上：海の地図（大きな帯）。
	var chart_win := Widgets.Win.new(Vector4(12, 8, 12, 8))
	chart_win.position = Vector2(12, 8)
	chart_win.custom_minimum_size = Vector2(W - 24, 52)
	chart_win.mouse_filter = Control.MOUSE_FILTER_IGNORE
	overlay.add_child(chart_win)
	var strip := Control.new()
	strip.custom_minimum_size = Vector2(W - 48, 34)
	chart_win.add_child(strip)
	# 左：行き先の一覧。
	var list := Widgets.Win.new(Vector4(6, 8, 8, 8))
	list.position = Vector2(12, 70)
	list.custom_minimum_size = Vector2(214, 0)
	overlay.add_child(list)
	var menu := Widgets.Menu.new()
	list.add_child(menu)
	for area in Game.areas:
		var note := ""
		if area.id == here:
			note = Game.t("here")
		elif not Game.area_open(area):
			note = Game.t("need_chart_short", {"n": int(area.chart) + 1})
		var item := menu.add(Game.pick(area.name), note)
		item.disabled = not Game.area_open(area)
	menu.add(Game.t("close"))
	# 右：説明。
	var talk := Widgets.Win.new(Vector4(14, 10, 14, 10))
	talk.position = Vector2(232, 70)
	talk.custom_minimum_size = Vector2(236, 180)
	talk.mouse_filter = Control.MOUSE_FILTER_IGNORE
	overlay.add_child(talk)
	var say := Widgets.label("", Widgets.TEXT)
	say.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	say.custom_minimum_size = Vector2(208, 0)
	talk.add_child(say)
	var ends := Game.world_ends()
	strip.draw.connect(func():
		var bar := Rect2(0, 10, strip.size.x, 10)
		var to_x := func(m: float) -> float: return bar.position.x + bar.size.x * (m - ends.x) / (ends.y - ends.x)
		strip.draw_style_box(Widgets.rounded(bar.grow(2), 5, Color("#d3ebe2"), 1, Color("#92c7bd")), bar.grow(2))
		var f := Widgets.font()
		for i in Game.areas.size():
			var area: Dictionary = Game.areas[i]
			var x0: float = to_x.call(float(area.from))
			var x1: float = to_x.call(float(area.to))
			var open := Game.area_open(area)
			var sel := menu.index == i
			var c := Color(area.tint)
			strip.draw_rect(Rect2(x0, bar.position.y, x1 - x0, bar.size.y), c.lightened(0.12 if sel else 0.02) if open else c.lerp(Color("#cadad5"), 0.75))
			if sel:
				strip.draw_rect(Rect2(x0, bar.position.y, x1 - x0, bar.size.y), Widgets.CORAL, false, 1.5)
			var name: String = Game.pick(area.short) if Game.seen_areas.has(area.id) or open else "？"
			var w := f.get_string_size(name, HORIZONTAL_ALIGNMENT_LEFT, -1, 16).x
			strip.draw_string(f, Vector2((x0 + x1) / 2.0 - w / 2.0, bar.end.y + 13), name, HORIZONTAL_ALIGNMENT_LEFT, -1, 16, Widgets.CORAL if sel else (Widgets.BLUE_INK if open else Color("#6f8e8b")))
		# 船のいる所。
		var bx: float = to_x.call(Game.spot_of(Game.area_by_id[here]))
		strip.draw_colored_polygon(PackedVector2Array([Vector2(bx - 6, 4), Vector2(bx + 6, 4), Vector2(bx + 4, 9), Vector2(bx - 4, 9)]), Widgets.CORAL)
		strip.draw_line(Vector2(bx, -2), Vector2(bx, 4), Widgets.CORAL, 1.0))
	var fill := func(i: int) -> void:
		strip.queue_redraw()
		if i >= Game.areas.size():
			say.text = Game.t("close")
			return
		var area: Dictionary = Game.areas[i]
		var lines: Array[String] = [Game.pick(area.name), Game.pick(area.lead), Game.t("floor_is", {"n": int(area.floor)})]
		if not Game.area_open(area):
			lines.append(Game.t("need_chart", {"n": int(area.chart) + 1}))
		say.text = "\n".join(lines)
		_typewrite(say, 70.0)
	menu.moved.connect(func(i): fill.call(i))
	menu.chosen.connect(func(i):
		if i >= Game.areas.size():
			_close_panel()
			return
		var area: Dictionary = Game.areas[i]
		if not Game.area_open(area):
			return
		close_overlay()
		sail_chosen.emit(area.id))
	_panel_menu = menu
	var start: int = Game.areas.find(Game.area_by_id[here])
	menu.select(start)
	fill.call(start)
	Widgets.brighten(overlay)
	if reopen:
		chart_win.open(0.03)
		list.open(0.06)
		talk.open(0.09)


# 派手な演出 -------------------------------------------------------------------

## 画面の上のもの（窓も字も）を、ぶるっと揺らす。
func shake_ui(amount: float) -> void:
	_ui_shake = maxf(_ui_shake, amount)


const RAINBOW := [Color("#ff5a4a"), Color("#ffb05a"), Color("#ffd84a"), Color("#6fe0a8"), Color("#4fc8d8"), Color("#7a9aff"), Color("#e06a9a")]


## 演出を出す。at は画面の位置。
func burst(kind: String, at: Vector2) -> void:
	match kind:
		"bite":
			_shockwave(at, 26.0, Color.WHITE, 0.35)
			_sparks(at, 12, 120.0, [Color.WHITE], 0.35)
		"hit":
			_shockwave(at, 60.0, Widgets.GOLD, 0.5)
			_shockwave(at, 40.0, Color.WHITE, 0.35, 0.08)
			_sparks(at, 40, 260.0, [Widgets.GOLD, Color.WHITE, Color("#ffb05a")], 0.6)
			_speedlines(at, 0.35)
			_punch(Game.t("fx_hit"), at + Vector2(0, -28), Widgets.GOLD, 48)
		"good":
			_shockwave(at, 50.0, Color.WHITE, 0.4)
			_sparks(at, 24, 200.0, [Widgets.GOLD, Color.WHITE], 0.5)
		"perfect":
			_shockwave(at, 70.0, Widgets.GOLD, 0.5)
			_shockwave(at, 46.0, Color.WHITE, 0.4, 0.06)
			_sparks(at, 50, 300.0, RAINBOW, 0.7)
			_stars(at, 10, 90.0)
			_speedlines(at, 0.3)
		"catch":
			_shockwave(at, 90.0, Color.WHITE, 0.6)
			_sparks(at, 40, 280.0, [Color.WHITE, Color("#c8f0ff")], 0.7)
			_confetti(150)
		"get":
			_punch(Game.t("fx_get"), at, Widgets.GOLD, 56)
			_stars(at, 16, 130.0)
			_shockwave(at, 80.0, Widgets.GOLD, 0.5)
			_sparks(at, 40, 240.0, RAINBOW, 0.8)
		"coins":
			for i in 40:
				var a := randf_range(-PI * 0.95, -PI * 0.05)
				particles.append({"k": "coin", "p": at, "v": Vector2.from_angle(a) * randf_range(120, 300), "t": -randf() * 0.25, "life": 1.8, "rot": 0.0, "spin": randf_range(-8, 8), "s": 1.0})
			_confetti(60)


## 大きな字をはずませて出す（点数など）。
func popup(text: String, at: Vector2, color := Widgets.GOLD, size := 32) -> void:
	_punch(text, at, color, size)


func _shockwave(at: Vector2, radius: float, color: Color, life: float, delay := 0.0) -> void:
	particles.append({"k": "ring", "p": at, "r": radius, "c": color, "t": -delay, "life": life})


func _sparks(at: Vector2, count: int, speed: float, colors: Array, life: float) -> void:
	for i in count:
		var a := randf() * TAU
		particles.append({"k": "spark", "p": at, "v": Vector2.from_angle(a) * speed * randf_range(0.4, 1.0), "c": colors[i % colors.size()], "t": 0.0, "life": life * randf_range(0.6, 1.0)})


func _stars(at: Vector2, count: int, speed: float) -> void:
	for i in count:
		var a := randf() * TAU
		particles.append({"k": "star", "p": at, "v": Vector2.from_angle(a) * speed * randf_range(0.5, 1.0), "c": RAINBOW[i % RAINBOW.size()], "t": 0.0, "life": randf_range(0.7, 1.1), "s": randf_range(3.0, 6.0)})


func _confetti(count: int) -> void:
	for i in count:
		particles.append({"k": "confetti", "p": Vector2(randf() * W, randf_range(-80, -4)), "v": Vector2(randf_range(-30, 30), randf_range(40, 120)), "c": RAINBOW[i % RAINBOW.size()], "t": -randf() * 0.4, "life": randf_range(2.0, 3.2), "rot": randf() * TAU, "spin": randf_range(-10, 10), "s": randf_range(2.0, 4.0)})


func _speedlines(at: Vector2, life: float) -> void:
	particles.append({"k": "lines", "p": at, "t": 0.0, "life": life, "seed": randi()})


func _punch(text: String, at: Vector2, color: Color, size: int) -> void:
	particles.append({"k": "text", "p": at, "text": text, "c": color, "t": 0.0, "life": 1.0, "size": size, "rot": randf_range(-0.12, 0.12)})


func _update_fx(dt: float) -> void:
	if _ui_shake > 0.0:
		_ui_shake = maxf(0.0, _ui_shake - dt * 18.0)
		root.position = Vector2(randf_range(-1, 1), randf_range(-1, 1)) * _ui_shake
	elif root.position != Vector2.ZERO:
		root.position = Vector2.ZERO
	if particles.is_empty():
		return
	for p in particles.duplicate():
		p.t += dt
		if p.t < 0.0:
			continue
		if p.has("v"):
			p.p += p.v * dt
			match p.k:
				"spark", "star":
					p.v *= pow(0.08, dt)
				"coin":
					p.v.y += 520.0 * dt
				"confetti":
					p.v.x += sin(p.t * 4.0 + p.rot) * 30.0 * dt
		if p.has("spin"):
			p.rot += p.spin * dt
		if p.t > p.life:
			particles.erase(p)
	fx.queue_redraw()


func _draw_fx() -> void:
	var f := Widgets.font()
	for p in particles:
		if p.t < 0.0:
			continue
		var k: float = clampf(p.t / p.life, 0.0, 1.0)
		match p.k:
			"ring":
				var r: float = p.r * (0.2 + 0.8 * (1.0 - pow(1.0 - k, 3.0)))
				fx.draw_arc(p.p, r, 0, TAU, 48, Color(p.c, 1.0 - k), 4.0 * (1.0 - k) + 1.0, true)
			"spark":
				var tail: Vector2 = p.v * 0.05
				fx.draw_line(p.p - tail, p.p, Color(p.c, 1.0 - k), 2.0, true)
			"star":
				var r2: float = p.s * (1.0 - k * 0.5)
				var pp: Vector2 = p.p
				var c: Color = Color(p.c, 1.0 - k)
				fx.draw_colored_polygon(PackedVector2Array([pp + Vector2(0, -r2 * 2), pp + Vector2(r2 * 0.4, 0), pp + Vector2(0, r2 * 2), pp + Vector2(-r2 * 0.4, 0)]), c)
				fx.draw_colored_polygon(PackedVector2Array([pp + Vector2(-r2 * 2, 0), pp + Vector2(0, r2 * 0.4), pp + Vector2(r2 * 2, 0), pp + Vector2(0, -r2 * 0.4)]), c)
			"confetti":
				fx.draw_set_transform(p.p, p.rot, Vector2(1.0, absf(cos(p.rot * 1.3))))
				fx.draw_rect(Rect2(-p.s, -p.s * 0.5, p.s * 2.0, p.s), Color(p.c, minf(1.0, (1.0 - k) * 3.0)))
				fx.draw_set_transform(Vector2.ZERO)
			"coin":
				var frame := int(p.t * 10.0) % _coin_frames.get_frame_count("spin")
				var tex := _coin_frames.get_frame_texture("spin", frame)
				fx.draw_texture_rect(tex, Rect2(p.p - Vector2(8, 8), Vector2(16, 16)), false, Color(1, 1, 1, minf(1.0, (1.0 - k) * 3.0)))
			"lines":
				var rng := RandomNumberGenerator.new()
				rng.seed = p.seed
				for i in 26:
					var a := rng.randf() * TAU
					var r0 := rng.randf_range(70, 120)
					fx.draw_line(p.p + Vector2.from_angle(a) * r0, p.p + Vector2.from_angle(a) * 400.0, Color(1, 1, 1, 0.35 * (1.0 - k)), rng.randf_range(1.0, 3.0), true)
			"text":
				var pop := 1.0 + 0.8 * exp(-p.t * 12.0)
				var size := int(p.size * pop)
				var w := f.get_string_size(p.text, HORIZONTAL_ALIGNMENT_LEFT, -1, size).x
				var a2 := clampf((1.0 - k) * 3.0, 0.0, 1.0)
				fx.draw_set_transform(p.p + Vector2(0, -k * 16.0), p.rot, Vector2.ONE)
				var pos := Vector2(-w / 2.0, size * 0.35)
				for d in range(4, 0, -1):
					fx.draw_string(f, pos + Vector2(d * 0.7, d * 0.9), p.text, HORIZONTAL_ALIGNMENT_LEFT, -1, size, Color(Widgets.GOLD_DARK.darkened(d * 0.08), a2))
				fx.draw_string_outline(f, pos, p.text, HORIZONTAL_ALIGNMENT_LEFT, -1, size, 8, Color(Widgets.INK, a2))
				fx.draw_string(f, pos, p.text, HORIZONTAL_ALIGNMENT_LEFT, -1, size, Color(p.c.lerp(Color.WHITE, 0.4 * sin(p.t * 30.0) + 0.4), a2))
				fx.draw_set_transform(Vector2.ZERO)


## 合わせの輪：暗い円の上に、金の当たり（バームクーヘン）。針がまわり、うしろに光の尾。
func _draw_ring() -> void:
	var c := ring_center
	if ring_on:
		var r := 34.0
		ring.draw_circle(c, r + 14, Color(Widgets.INK, 0.72))
		ring.draw_arc(c, r + 14, 0, TAU, 64, Color(Widgets.EDGE, 0.8), 1.2, true)
		ring.draw_arc(c, r, 0, TAU, 64, Color(Widgets.FILL_TOP, 0.9), 12.0, true)
		# 当たり（太い金の弧）と、真ん中のパーフェクト（白）。
		var a0 := deg_to_rad(ring_from - 90.0)
		var a1 := deg_to_rad(ring_from + ring_size - 90.0)
		var pulse := 0.85 + 0.15 * sin(_clock * 12.0)
		ring.draw_arc(c, r, a0, a1, 24, Color(Widgets.GOLD_DARK, 0.9), 13.0, true)
		ring.draw_arc(c, r, a0, a1, 24, Color(Widgets.GOLD, pulse), 10.0, true)
		var mid := (a0 + a1) / 2.0
		var core := (a1 - a0) * 0.15
		ring.draw_arc(c, r, mid - core, mid + core, 8, Color(1, 1, 1, 0.95), 10.0, true)
		# 針の尾。
		for i in _ring_trail.size():
			var t := deg_to_rad(_ring_trail[i] - 90.0)
			ring.draw_line(c + Vector2.from_angle(t) * 18.0, c + Vector2.from_angle(t) * (r + 9.0), Color(1, 1, 1, 0.28 * (1.0 - float(i) / _ring_trail.size())), 3.0, true)
		# 針。
		var na := deg_to_rad(ring_angle - 90.0)
		ring.draw_line(c + Vector2.from_angle(na) * 14.0, c + Vector2.from_angle(na) * (r + 11.0), Widgets.INK, 5.0, true)
		ring.draw_line(c + Vector2.from_angle(na) * 14.0, c + Vector2.from_angle(na) * (r + 11.0), Color.WHITE, 2.5, true)
		ring.draw_circle(c + Vector2.from_angle(na) * (r + 11.0), 3.0, Widgets.GOLD)
		# 真ん中：のこりの回数。
		var f := Widgets.font()
		var n := str(ring_hits.x)
		var w := f.get_string_size(n, HORIZONTAL_ALIGNMENT_LEFT, -1, 32).x
		ring.draw_string_outline(f, c + Vector2(-w / 2.0, 11), n, HORIZONTAL_ALIGNMENT_LEFT, -1, 32, 6, Widgets.INK)
		ring.draw_string(f, c + Vector2(-w / 2.0, 11), n, HORIZONTAL_ALIGNMENT_LEFT, -1, 32, Widgets.GOLD)
		# 下に、押すキー。
		var key := Game.t("ring_key")
		var kw := f.get_string_size(key, HORIZONTAL_ALIGNMENT_LEFT, -1, 16).x
		var tag := Rect2(c.x - kw / 2.0 - 6, c.y + r + 6, kw + 12, 17)
		ring.draw_style_box(Widgets.rounded(tag, 4, Color(Widgets.INK, 0.9), 1, Widgets.GOLD), tag)
		ring.draw_string(f, Vector2(tag.position.x + 6, tag.end.y - 3), key, HORIZONTAL_ALIGNMENT_LEFT, -1, 16, Widgets.GOLD)
	if _ring_pop_t >= 0.0:
		var k := _ring_pop_t
		var f := Widgets.font()
		var size := int(32 * (1.0 + 0.5 * exp(-k * 10.0)))
		var w := f.get_string_size(_ring_pop, HORIZONTAL_ALIGNMENT_LEFT, -1, size).x
		var p := c + Vector2(-w / 2.0, -10.0 - k * 24.0)
		var a := clampf((0.9 - k) / 0.3, 0.0, 1.0)
		ring.draw_string_outline(f, p, _ring_pop, HORIZONTAL_ALIGNMENT_LEFT, -1, size, 6, Color(Widgets.INK, a))
		ring.draw_string(f, p, _ring_pop, HORIZONTAL_ALIGNMENT_LEFT, -1, size, Color(_ring_pop_color, a))


func show_shop(message := "") -> void:
	var keep := _panel_menu.index if panel == "shop" and _panel_menu != null else 0
	var reopen := panel != "shop"
	_shade(0.3, true)
	panel = "shop"
	var sub_tab := _shop_tab == "sub"
	var kinds := ["sub_hull", "sub_armor", "sub_tank", "sub_engine", "sub_net"] if sub_tab else ["reel", "line", "rod", "chart"]
	var greet := Game.t("shop_sub_greet") if sub_tab else Game.t("shop_greet")
	# 見出しとコイン。
	var head := Widgets.Win.new(Vector4(12, 5, 14, 6))
	head.position = Vector2(12, 10)
	head.add_child(Widgets.label(Game.t("port"), Widgets.GOLD))
	overlay.add_child(head)
	# つまみ（釣り道具・潜水艇）。←→ か、さわってかえる。
	var tabs := HBoxContainer.new()
	tabs.add_theme_constant_override("separation", 4)
	for tab in ["fishing", "sub"]:
		var chip := _dex_tab(Game.t("shop_tab_" + tab), tab == _shop_tab)
		chip.gui_input.connect(func(event: InputEvent):
			if event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT and _shop_tab != tab:
				_shop_switch())
		tabs.add_child(chip)
	tabs.add_child(Widgets.label(Game.t("shop_tab_hint"), Widgets.BLUE_INK))
	overlay.add_child(tabs)
	head.resized.connect(func(): tabs.position = Vector2(head.position.x + head.size.x + 8, 16))
	var coins := Widgets.Win.new(Vector4(10, 5, 12, 6))
	coins.add_child(_coin_row(str(Game.coins)))
	overlay.add_child(coins)
	_place(coins, func(s): return Vector2(W - 12 - s.x, 10))
	# 左：品物の一覧。
	var list := Widgets.Win.new(Vector4(6, 8, 8, 8))
	list.position = Vector2(12, 44)
	list.custom_minimum_size = Vector2(176, 150)
	overlay.add_child(list)
	var menu := Widgets.Menu.new()
	list.add_child(menu)
	for kind in kinds:
		menu.add(Game.pick(Game.upgrades[kind].name), Game.t("level", {"n": Game.levels[kind] + 1}))
	var spacer := Control.new()
	spacer.custom_minimum_size = Vector2(0, 8)
	menu.add_child(spacer)
	menu.add(Game.t("close"))
	# 右：くわしく。
	var detail := Widgets.Win.new(Vector4(14, 10, 14, 10))
	detail.position = Vector2(196, 44)
	detail.custom_minimum_size = Vector2(272, 150)
	overlay.add_child(detail)
	var dcol := VBoxContainer.new()
	dcol.add_theme_constant_override("separation", 4)
	detail.add_child(dcol)
	# 下：お店の人のことば。
	var talk := Widgets.Win.new(Vector4(14, 8, 14, 8))
	talk.position = Vector2(12, 202)
	talk.custom_minimum_size = Vector2(W - 24, 56)
	talk.mouse_filter = Control.MOUSE_FILTER_IGNORE
	overlay.add_child(talk)
	var say := Widgets.label(message if message != "" else greet, Widgets.TEXT)
	say.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	talk.add_child(say)
	_typewrite(say)

	var fill := func(i: int) -> void:
		for child in dcol.get_children():
			child.queue_free()
		if i >= kinds.size():
			dcol.add_child(Widgets.label(Game.t("close"), Widgets.SUB))
			return
		var kind: String = kinds[i]
		var info: Dictionary = Game.upgrades[kind]
		var top := HBoxContainer.new()
		dcol.add_child(top)
		var nm := Widgets.label(Game.pick(info.name), Widgets.GOLD)
		nm.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		top.add_child(nm)
		top.add_child(_pips(Game.levels[kind], info.levels.size()))
		dcol.add_child(Widgets.label(Game.pick(info.effect), Widgets.SUB))
		var fmt := func(v: float) -> String:
			if kind == "reel":
				return "%d m" % int(v)
			if kind == "sub_hull":
				return "%d" % int(v)
			if kind == "sub_armor":
				return "%d%%" % int(round(v * 100.0))
			if kind == "sub_tank":
				return Game.t("sub_seconds", {"n": int(v)})
			if kind == "sub_engine":
				return "%.1f m/s" % v
			if kind == "chart":
				return Game.t("places_n", {"n": Game.areas.filter(func(a): return int(a.chart) <= int(v)).size()})
			return "×%.2f" % v
		# 海図は、買うと行けるようになる場所を、お店の人が教える。
		if kind == "chart" and Game.next_price(kind) >= 0 and message == "":
			var next_level: int = Game.levels.chart + 1
			var names: Array = []
			for area in Game.areas:
				if int(area.chart) == next_level:
					names.append(Game.pick(area.name))
			say.text = Game.t("opens", {"areas": "・".join(names)})
		elif message == "":
			say.text = greet
		var row := HBoxContainer.new()
		row.add_theme_constant_override("separation", 6)
		dcol.add_child(row)
		row.add_child(Widgets.label(Game.t("now"), Widgets.SUB))
		row.add_child(Widgets.label(fmt.call(Game.stat(kind)), Widgets.TEXT))
		var price := Game.next_price(kind)
		if price >= 0:
			row.add_child(Widgets.label("→", Widgets.GOLD))
			row.add_child(Widgets.label(Game.t("next"), Widgets.SUB))
			row.add_child(Widgets.label(fmt.call(float(info.levels[Game.levels[kind] + 1])), Widgets.GREEN))
			var line := ColorRect.new()
			line.color = Color(Widgets.EDGE, 0.2)
			line.custom_minimum_size = Vector2(0, 1)
			dcol.add_child(line)
			var cost := _coin_row(Game.t("price", {"n": price}))
			if Game.coins < price:
				(cost.get_node("Text") as Label).add_theme_color_override("font_color", Widgets.RED)
			dcol.add_child(cost)
			var buy := Widgets.label("▶ " + Game.t("buy", {"n": price}), Widgets.TEXT if Game.coins >= price else Widgets.SUB)
			dcol.add_child(buy)
		else:
			dcol.add_child(Widgets.label(Game.t("max_level"), Widgets.GOLD))
		Widgets.brighten(detail)
	menu.moved.connect(func(i): fill.call(i))
	menu.chosen.connect(func(i):
		if i >= kinds.size():
			_close_panel()
			return
		var kind: String = kinds[i]
		var price := Game.next_price(kind)
		if price < 0:
			show_shop(Game.t("shop_maxed"))
		elif Game.buy(kind):
			show_shop(Game.t("shop_bought", {"name": Game.pick(Game.upgrades[kind].name), "n": Game.levels[kind] + 1}))
			_level_up_flash()
		else:
			show_shop(Game.t("not_enough")))
	_panel_menu = menu
	menu.select(keep)
	fill.call(keep)
	Widgets.brighten(overlay)
	if reopen:
		head.open()
		coins.open(0.03)
		list.open(0.05)
		detail.open(0.08)
		talk.open(0.1)


## お店のつまみをかえる。
func _shop_switch() -> void:
	_shop_tab = "sub" if _shop_tab == "fishing" else "fishing"
	show_shop()


func _level_up_flash() -> void:
	var flash := ColorRect.new()
	flash.color = Color(1, 0.95, 0.7, 0.5)
	flash.size = Vector2(W, H)
	flash.mouse_filter = Control.MOUSE_FILTER_IGNORE
	overlay.add_child(flash)
	flash.create_tween().tween_property(flash, "modulate:a", 0.0, 0.35)


## 段階の玉（● がいまの段階まで）。
func _pips(level: int, count: int) -> Control:
	var c := Control.new()
	c.custom_minimum_size = Vector2(count * 10, 16)
	c.mouse_filter = Control.MOUSE_FILTER_IGNORE
	c.draw.connect(func():
		for i in count:
			var p := Vector2(5 + i * 10, 8)
			if i <= level:
				c.draw_circle(p, 3.5, Widgets.GOLD)
				c.draw_circle(p + Vector2(-1, -1), 1.2, Color(1, 1, 1, 0.7))
			else:
				c.draw_arc(p, 3.5, 0, TAU, 16, Widgets.SUB, 1.0, true))
	return c


func show_dex(page := -1) -> void:
	var reopen := panel != "dex"
	_shade(0.3, true)
	panel = "dex"
	if page >= 0:
		_dex_page = page
	var total := Game.fish.size()
	# 見出し：図鑑と、集まりぐあい。
	var head := Widgets.Win.new(Vector4(12, 5, 14, 6))
	head.position = Vector2(12, 5)
	head.custom_minimum_size = Vector2(W - 24, 0)
	overlay.add_child(head)
	var hrow := HBoxContainer.new()
	hrow.add_theme_constant_override("separation", 10)
	head.add_child(hrow)
	hrow.add_child(Widgets.label(Game.t("dex"), Widgets.GOLD))
	hrow.add_child(Widgets.label(Game.t("dex_lead", {"n": Game.dex.size(), "m": total}), Widgets.TEXT))
	var prog := Widgets.Bar.new()
	prog.color = Widgets.TEAL
	prog.color_low = Widgets.TEAL
	prog.custom_minimum_size = Vector2(0, 6)
	prog.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	prog.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	prog.set_value(float(Game.dex.size()) / total)
	prog.trail = prog.value
	if reopen:
		var complete := prog.value
		prog.value = 0
		prog.trail = 0
		prog.create_tween().tween_method(prog.set_value, 0.0, complete, 0.7).set_ease(Tween.EASE_OUT).set_trans(Tween.TRANS_CUBIC)
	hrow.add_child(prog)
	var fmenu := Widgets.Menu.new()
	fmenu.custom_minimum_size = Vector2(76, 0)
	fmenu.add(Game.t("close"))
	fmenu.chosen.connect(func(_i): _close_panel())
	hrow.add_child(fmenu)
	# 場所のつまみ（行っていない場所は ？？？）。
	var tabs := HBoxContainer.new()
	tabs.position = Vector2(14, 41)
	tabs.add_theme_constant_override("separation", 3)
	overlay.add_child(tabs)
	_dex_tabs = []
	for i in Game.areas.size():
		var area: Dictionary = Game.areas[i]
		var k := i
		var tab := _dex_tab(Game.pick(area.short) if Game.seen_areas.has(area.id) else "？？？", i == _dex_page)
		tab.gui_input.connect(func(e):
			if e is InputEventMouseButton and e.pressed:
				show_dex(k))
		tabs.add_child(tab)
		_dex_tabs.append(tab)
	# 左：その場所の魚の札。
	var grid_win := Widgets.Win.new(Vector4(8, 8, 8, 8))
	grid_win.position = Vector2(12, 63)
	grid_win.custom_minimum_size = Vector2(268, 134)
	overlay.add_child(grid_win)
	_dex_grid = GridContainer.new()
	_dex_grid.columns = 5
	_dex_grid.add_theme_constant_override("h_separation", 3)
	_dex_grid.add_theme_constant_override("v_separation", 3)
	grid_win.add_child(_dex_grid)
	# 右：くわしく（立体の魚・名前・記録）。
	var detail := Widgets.Win.new(Vector4(10, 8, 10, 8))
	detail.position = Vector2(286, 63)
	detail.custom_minimum_size = Vector2(182, 134)
	overlay.add_child(detail)
	var dcol := VBoxContainer.new()
	dcol.add_theme_constant_override("separation", 2)
	detail.add_child(dcol)
	var view_box := Control.new()
	view_box.custom_minimum_size = Vector2(162, 76)
	view_box.clip_contents = true
	dcol.add_child(view_box)
	var dname := Widgets.label("", Widgets.GOLD)
	dname.clip_text = true
	dname.custom_minimum_size = Vector2(162, 0)
	dcol.add_child(dname)
	var drec := Widgets.label("", Widgets.TEAL)
	dcol.add_child(drec)
	# 下：図鑑の文・出る場所・条件。
	var foot := Widgets.Win.new(Vector4(14, 7, 14, 7))
	foot.position = Vector2(12, 204)
	foot.custom_minimum_size = Vector2(W - 24, 58)
	foot.mouse_filter = Control.MOUSE_FILTER_IGNORE
	overlay.add_child(foot)
	var dtext := Widgets.label("", Widgets.TEXT)
	dtext.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	dtext.custom_minimum_size = Vector2(W - 52, 0)
	foot.add_child(dtext)

	var home: String = Game.areas[_dex_page].id
	_dex_list = Game.fish.filter(func(e): return e.home == home)
	_dex_cells = []
	if not Game.seen_areas.has(home):
		var note := Widgets.label(Game.t("dex_area_unknown"), Widgets.SUB)
		_dex_grid.add_child(note)
	else:
		for i in _dex_list.size():
			var entry: Dictionary = _dex_list[i]
			var cell := _dex_cell(entry, Game.dex.has(entry.id))
			var k := i
			cell.mouse_entered.connect(func(): _dex_select(k))
			cell.gui_input.connect(func(e):
				if e is InputEventMouseButton and e.pressed:
					_dex_select(k))
			_dex_grid.add_child(cell)
			if reopen:
				cell.modulate.a = 0
				cell.create_tween().tween_property(cell, "modulate:a", 1.0, 0.18).set_delay(i * 0.025)
			_dex_cells.append(cell)
	_dex_show = func(i: int) -> void:
		for child in view_box.get_children():
			child.queue_free()
		if i < 0 or i >= _dex_list.size():
			dname.text = ""
			drec.text = ""
			dtext.text = Game.pick(Game.areas[_dex_page].lead) if Game.seen_areas.has(home) else Game.t("dex_area_unknown")
			return
		var entry: Dictionary = _dex_list[i]
		var known: bool = Game.dex.has(entry.id)
		var exhibit := ShowcaseFX.new()
		exhibit.size = view_box.custom_minimum_size
		view_box.add_child(exhibit)
		var view := VoxelView.new()
		view.size = view_box.custom_minimum_size
		view_box.add_child(view)
		view.setup(entry.id, not known, true)
		var lines: Array[String] = []
		if known:
			var record: Dictionary = Game.dex[entry.id]
			dname.text = Game.pick(entry.name)
			drec.text = Game.t("record_relic", {"n": record.count}) if Game.is_item(entry) else Game.t("record", {"n": record.count, "m": record.best_cm})
			lines.append(Game.pick(entry.dex))
		else:
			dname.text = Game.t("unknown")
			drec.text = ""
			lines.append(Game.t("dex_hint") + Game.where_text(entry))
		var cond := Game.cond_text(entry)
		if cond != "":
			lines.append(cond)
		dtext.text = "\n".join(lines)
		_typewrite(dtext, 80.0)
	if reopen:
		head.open()
		grid_win.open(0.04)
		detail.open(0.08)
		foot.open(0.1)
	Widgets.brighten(overlay)
	_dex_select(0 if not _dex_cells.is_empty() else -1)


## 場所のつまみ。
func _dex_tab(text: String, on: bool) -> Control:
	var c := Control.new()
	var f := Widgets.font()
	c.custom_minimum_size = Vector2(f.get_string_size(text, HORIZONTAL_ALIGNMENT_LEFT, -1, 16).x + 14, 19)
	c.mouse_filter = Control.MOUSE_FILTER_STOP
	c.draw.connect(func():
		var r := Rect2(Vector2.ZERO, c.size)
		c.draw_style_box(Widgets.rounded(r, 5, Widgets.SEA_BLUE if on else Widgets.PAPER, 1, Widgets.SEA_BLUE if on else Color("#a8d3cd")), r)
		c.draw_string(f, Vector2(7, 15), text, HORIZONTAL_ALIGNMENT_LEFT, -1, 16, Color.WHITE if on else Widgets.BLUE_INK))
	return c


func _dex_move(d: int) -> void:
	var n := _dex_cells.size()
	if abs(d) == 1:
		# 左右のはしから、となりの場所のページへ。
		var col := _dex_index % 5 if n > 0 else 0
		if n == 0 or (d < 0 and (col == 0 or _dex_index == 0)) or (d > 0 and (col == 4 or _dex_index >= n - 1)):
			show_dex(posmod(_dex_page + d, Game.areas.size()))
			return
	if n == 0:
		return
	_dex_select(clampi(_dex_index + d, 0, n - 1))


func _dex_select(i: int) -> void:
	_dex_index = i
	for k in _dex_cells.size():
		_dex_cells[k].set_meta("selected", k == i)
		_dex_cells[k].queue_redraw()
	if _dex_show.is_valid():
		_dex_show.call(i)


## 図鑑の札：魚の絵（まだなら影）と、えらばれていると金のふち。条件つきのものには星。
func _dex_cell(entry: Dictionary, known: bool) -> Control:
	var c := Control.new()
	c.custom_minimum_size = Vector2(48, 38)
	c.mouse_filter = Control.MOUSE_FILTER_STOP
	c.set_meta("selected", false)
	var tex := Sheet.still(entry.id)
	var tsize := tex.get_size()
	var fit := minf(44.0 / tsize.x, 32.0 / tsize.y)
	var scale := 2.0 if fit >= 2.0 else (1.0 if fit >= 1.0 else fit)
	if scale < 1.0:
		c.texture_filter = CanvasItem.TEXTURE_FILTER_LINEAR
	var special := Game.cond_text(entry) != ""
	c.draw.connect(func():
		var r := Rect2(Vector2.ZERO, c.size)
		var sel: bool = c.get_meta("selected")
		c.draw_style_box(Widgets.rounded(r.grow(-1), 4, Color("#e4f3ec") if known else Color("#d0e4e0"), 1, Widgets.CORAL if sel else Color("#a8d3cd")), r.grow(-1))
		if sel:
			Widgets.vgradient(c, Rect2(2, 2, c.size.x - 4, c.size.y * 0.5), Color("#ffe6a8"), Color(1, 0.94, 0.80, 0))
		var s := tsize * scale
		var at := ((c.size - s) / 2.0 + Vector2(0, -1)).round()
		c.draw_texture_rect(tex, Rect2(at, s), false, Color.WHITE if known else Color(0.05, 0.07, 0.16, 1.0))
		if special:
			Widgets.diamond(c, Vector2(c.size.x - 7, 7), 3.0, Widgets.CORAL)
		if not known:
			var f := Widgets.font()
			c.draw_string(f, Vector2(c.size.x / 2.0 - 4, c.size.y - 3), "?", HORIZONTAL_ALIGNMENT_LEFT, -1, 16, Widgets.BLUE_INK))
	return c
