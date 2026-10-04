class_name TitleScreen
extends CanvasLayer
## タイトル画面。夕暮れの水平線に小さな船。のばした糸が、水の中で、えらんでいる項目を指す。
## 下へいくほど海は暗くなり、遠くをクジラの影がゆっくり通る。字はこの画面だけドットではない
## （M PLUS Rounded 1c）。はじめは暗い所から、ロゴ → 糸 → メニューの順に静かに現れる。
## 決めると、船へ近づきながら消えて、釣りの画面になる（started）。
signal started

const W := 480.0
const H := 270.0
const HORIZON := 124.0
const SUN := Vector2(404, 114)
const BOAT := Vector2(262, HORIZON - 6)
const ROD_TIP := BOAT + Vector2(22, -28)
const INTRO_END := 1.9
const DEPART_TIME := 1.15

const INK := Color("#08111f")
const MIST := Color("#93abc2")
const FOAM := Color("#eef3f7")
const AMBER := Color("#e8c391")
const LURE := Color("#ffd9a0")

var root: Control
var world: Control
var back: Control
var front: Control
var ui: Control
var logo: Control
var subtitle: Label
var tagline: Label
var menu: TitleMenu
var footer: Control
var collection: Label
var keys: Label
var guide: Control
var guide_panel: Control
var veil: ColorRect
var sea_material: ShaderMaterial

var elapsed := 0.0
var intro := 0.0
var departing := false
var depart := 0.0
var water_ripples: Array[Dictionary] = []
var snow: Array[Vector4] = []
var creatures: Array[Dictionary] = []
var lure := Vector2.ZERO
var underline := 0.0
var _underline_for := -1

static var _faces := {}
static var _glow: GradientTexture2D


## この画面の字（なめらかな丸ゴシック）。ない字はドットの字にまかせる。
static func face(weight := "Medium", spacing := 0) -> Font:
	var key := "%s:%d" % [weight, spacing]
	if not _faces.has(key):
		var base: FontFile = load("res://assets/fonts/MPLUSRounded1c-%s.ttf" % weight)
		base.antialiasing = TextServer.FONT_ANTIALIASING_GRAY
		base.hinting = TextServer.HINTING_LIGHT
		base.fallbacks = [Widgets.font()]
		var v := FontVariation.new()
		v.base_font = base
		v.spacing_glyph = spacing
		_faces[key] = v
	return _faces[key]


static func glow() -> GradientTexture2D:
	if _glow == null:
		_glow = GradientTexture2D.new()
		_glow.width = 128
		_glow.height = 128
		_glow.fill = GradientTexture2D.FILL_RADIAL
		_glow.fill_from = Vector2(0.5, 0.5)
		_glow.fill_to = Vector2(1.0, 0.5)
		var g := Gradient.new()
		g.set_color(0, Color.WHITE)
		g.set_color(1, Color(1, 1, 1, 0))
		g.add_point(0.3, Color(1, 1, 1, 0.45))
		_glow.gradient = g
	return _glow


func _ready() -> void:
	layer = 30
	root = Control.new()
	root.size = Vector2(W, H)
	root.texture_filter = CanvasItem.TEXTURE_FILTER_LINEAR
	var theme := Theme.new()
	theme.default_font = face()
	theme.default_font_size = 12
	root.theme = theme
	add_child(root)
	root.gui_input.connect(_on_root_input)

	world = _layer(root)
	world.pivot_offset = BOAT + Vector2(0, -8)
	var sea := ColorRect.new()
	sea.size = Vector2(W, H)
	sea.mouse_filter = Control.MOUSE_FILTER_IGNORE
	sea_material = ShaderMaterial.new()
	sea_material.shader = load("res://scripts/ui/title_sea.gdshader")
	sea_material.set_shader_parameter("horizon", HORIZON)
	sea_material.set_shader_parameter("sun", SUN)
	sea.material = sea_material
	world.add_child(sea)
	back = _layer(world)
	back.draw.connect(_draw_back)
	_add_creatures()
	front = _layer(world)
	front.draw.connect(_draw_front)

	ui = _layer(root)
	logo = _layer(ui)
	var logo_material := ShaderMaterial.new()
	logo_material.shader = load("res://scripts/ui/title_logo.gdshader")
	logo_material.set_shader_parameter("top", 26.0)
	logo_material.set_shader_parameter("bottom", 66.0)
	logo.material = logo_material
	logo.draw.connect(_draw_logo)
	var sub_text := Game.t("title")
	if sub_text == "DEEP LINE":
		sub_text = "ディープライン"
	subtitle = _label(sub_text, "Medium", 11, AMBER, 3)
	subtitle.position = Vector2(58, 72)
	tagline = _label(Game.t("menu_tagline"), "Medium", 10, Color(0.86, 0.88, 0.93, 0.78), 1)
	tagline.position = Vector2(37, 93)
	_fit(tagline, BOAT.x - 40 - tagline.position.x, [[10, 1], [10, 0], [9, 0], [8, 0]])

	menu = TitleMenu.new()
	menu.position = Vector2(ROD_TIP.x + 28, 156)
	menu.size = Vector2(W - 16 - (ROD_TIP.x + 28), 52)
	ui.add_child(menu)
	menu.add(_start_text())
	menu.add(Game.t("menu_help"))
	menu.chosen.connect(func(i):
		if i == 0:
			_begin()
		else:
			_show_guide())

	footer = _layer(ui)
	collection = _label("", "Medium", 9, MIST, 1)
	collection.reparent(footer)
	collection.position = Vector2(36, 249)
	keys = _label(Game.t("menu_keys"), "Medium", 9, Color(MIST, 0.7), 1)
	keys.reparent(footer)
	keys.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	keys.size = Vector2(200, 14)
	keys.position = Vector2(W - 36 - 200, 249)
	footer.draw.connect(func(): footer.draw_line(Vector2(36, 244), Vector2(W - 36, 244), Color(MIST, 0.16), 0.5, true))
	_refresh_collection()
	Game.changed.connect(_refresh_collection)

	_build_guide()
	veil = ColorRect.new()
	veil.size = Vector2(W, H)
	veil.color = Color("#02060d")
	veil.mouse_filter = Control.MOUSE_FILTER_IGNORE
	root.add_child(veil)

	var random := RandomNumberGenerator.new()
	random.seed = 7
	for i in 46:
		snow.append(Vector4(random.randf() * W, random.randf() * 160.0, random.randf_range(0.4, 1.0), random.randf() * TAU))
	lure = _lure_target()
	_apply()


func _layer(parent: Node) -> Control:
	var c := Control.new()
	c.size = Vector2(W, H)
	c.mouse_filter = Control.MOUSE_FILTER_IGNORE
	parent.add_child(c)
	return c


func _label(text: String, weight: String, size: int, color: Color, spacing := 0) -> Label:
	var l := Label.new()
	l.text = text
	l.add_theme_font_override("font", face(weight, spacing))
	l.add_theme_font_size_override("font_size", size)
	l.add_theme_color_override("font_color", color)
	l.mouse_filter = Control.MOUSE_FILTER_IGNORE
	ui.add_child(l)
	return l


## 長い言葉は、字のあいだ → 字の大きさの順に詰めて、幅に収める。
func _fit(l: Label, width: float, steps: Array) -> void:
	for step in steps:
		var f := face("Medium", step[1])
		l.add_theme_font_override("font", f)
		l.add_theme_font_size_override("font_size", step[0])
		if f.get_string_size(l.text, HORIZONTAL_ALIGNMENT_LEFT, -1, step[0]).x <= width:
			return


func _start_text() -> String:
	return Game.t("menu_continue") if Game.dex.size() > 0 or Game.best_depth > 0 else Game.t("menu_start")


## 遠くの生きもの：影絵にして、とてもゆっくり動かす。
func _add_creatures() -> void:
	_creature("boat", BOAT, 1.0, Color("#0a0d1a"), 0.0, 0.9)
	_creature("angler", BOAT + Vector2(2, -20), 1.0, Color("#0a0d1a"), 0.0, 0.9)
	_creature("blue-whale", Vector2(60, 214), 1.0, Color(0.015, 0.05, 0.11, 0.32), 3.0, 0.0)
	for i in 6:
		_creature("sanma", Vector2(40 + i * 15 + (i % 2) * 6, 166 + (i * 7) % 13), 1.0, Color(0.07, 0.20, 0.30, 0.65), 5.5, 0.0)
	_creature("jellyfish", Vector2(196, 214), 1.0, Color(0.45, 0.85, 0.90, 0.28), 0.0, 0.0)


func _creature(id: String, at: Vector2, zoom: float, tint: Color, speed: float, rim: float) -> void:
	var s := AnimatedSprite2D.new()
	s.sprite_frames = Sheet.frames(id)
	s.play(s.sprite_frames.get_animation_names()[0])
	s.speed_scale = 0.35
	s.texture_filter = CanvasItem.TEXTURE_FILTER_NEAREST
	s.position = at
	s.scale = Vector2.ONE * zoom
	var m := ShaderMaterial.new()
	m.shader = load("res://scripts/ui/title_silhouette.gdshader")
	m.set_shader_parameter("tint", tint)
	m.set_shader_parameter("rim", rim)
	m.set_shader_parameter("rim_color", Color("#f4b98a"))
	s.material = m
	world.add_child(s)
	creatures.append({"node": s, "origin": at, "speed": speed, "phase": creatures.size() * 1.7})


func _build_guide() -> void:
	guide = Control.new()
	guide.size = Vector2(W, H)
	guide.visible = false
	root.add_child(guide)
	guide.gui_input.connect(func(event):
		if event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT:
			_close_guide())
	var scrim := ColorRect.new()
	scrim.size = Vector2(W, H)
	scrim.color = Color(0.01, 0.03, 0.07, 0.7)
	scrim.mouse_filter = Control.MOUSE_FILTER_IGNORE
	guide.add_child(scrim)
	guide_panel = Control.new()
	guide_panel.position = Vector2(34, 30)
	guide_panel.size = Vector2(W - 68, H - 60)
	guide_panel.mouse_filter = Control.MOUSE_FILTER_IGNORE
	guide_panel.draw.connect(func():
		var r := Rect2(Vector2.ZERO, guide_panel.size)
		guide_panel.draw_style_box(Widgets.rounded(r, 8, Color(0.03, 0.07, 0.13, 0.975), 1, Color(0.62, 0.74, 0.86, 0.22)), r)
		Widgets.vgradient(guide_panel, Rect2(2, 2, r.size.x - 4, 40), Color(0.35, 0.55, 0.70, 0.08), Color(0.35, 0.55, 0.70, 0))
		guide_panel.draw_line(Vector2(20, 38), Vector2(r.size.x - 20, 38), Color(MIST, 0.18), 0.5, true)
		for i in range(1, 3):
			var x := 20 + (r.size.x - 40) * i / 3.0
			guide_panel.draw_line(Vector2(x, 50), Vector2(x, r.size.y - 44), Color(MIST, 0.12), 0.5, true))
	guide.add_child(guide_panel)
	var heading := _guide_label(Game.t("menu_help"), "Bold", 13, FOAM, 2)
	heading.position = Vector2(20, 13)
	# 「01  見出し」の行と、その説明の行。最後の1行は、しめくくりの一言。
	var lines := Game.t("menu_controls").split("\n")
	var steps: Array[Array] = []
	var note := ""
	for line in lines:
		var m := RegEx.create_from_string("^(\\d+)\\s+(.*)$").search(line)
		if m:
			steps.append([m.get_string(1), m.get_string(2), ""])
		elif not steps.is_empty() and steps[-1][2] == "":
			steps[-1][2] = line
		else:
			note = line
	var col_w := (guide_panel.size.x - 40) / 3.0
	for i in steps.size():
		var x := 20 + col_w * i + (10 if i > 0 else 0)
		var w := col_w - (20 if i > 0 else 10)
		var number := _guide_label(steps[i][0], "Light", 20, AMBER, 1)
		number.position = Vector2(x, 48)
		var title := _guide_label(steps[i][1], "Bold", 11, FOAM, 1)
		title.position = Vector2(x, 76)
		title.custom_minimum_size = Vector2(w, 0)
		title.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		title.size = Vector2(w, 0)
		var body := _guide_label(steps[i][2], "Medium", 9, Color(0.78, 0.84, 0.90), 0)
		body.position = Vector2(x, 96)
		body.custom_minimum_size = Vector2(w, 0)
		body.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		body.size = Vector2(w, 0)
		body.add_theme_constant_override("line_spacing", 2)
	var foot := _guide_label(note, "Medium", 9, Color(MIST, 0.9), 0)
	foot.position = Vector2(20, guide_panel.size.y - 30)
	foot.custom_minimum_size = Vector2(guide_panel.size.x - 140, 0)
	foot.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	foot.size = Vector2(guide_panel.size.x - 140, 0)
	var close := _guide_label(Game.t("close") + "  ↵", "Medium", 10, FOAM, 1)
	close.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	close.size = Vector2(90, 16)
	close.position = Vector2(guide_panel.size.x - 20 - 90, guide_panel.size.y - 31)


func _guide_label(text: String, weight: String, size: int, color: Color, spacing: int) -> Label:
	var l := Label.new()
	l.text = text
	l.add_theme_font_override("font", face(weight, spacing))
	l.add_theme_font_size_override("font_size", size)
	l.add_theme_color_override("font_color", color)
	l.mouse_filter = Control.MOUSE_FILTER_IGNORE
	guide_panel.add_child(l)
	return l


# 描く -------------------------------------------------------------------------

func _draw_logo() -> void:
	var f := face("Light", 0)
	var text := "DEEP LINE"
	var size := 44
	var x := 34.0
	var base := 62.0
	var spacing := 5.0
	var gap_x := 0.0
	for i in text.length():
		var ch := text[i]
		var adv := f.get_string_size(ch, HORIZONTAL_ALIGNMENT_LEFT, -1, size).x
		if ch == " ":
			gap_x = x + adv * 0.5 + spacing * 0.5
			x += adv + spacing
			continue
		var k := _ease(clampf((intro - 0.35 - i * 0.06) / 0.7, 0, 1))
		logo.draw_string(f, Vector2(x, base + (1.0 - k) * 6.0), ch, HORIZONTAL_ALIGNMENT_LEFT, -1, size, Color(1, 1, 1, k))
		x += adv + spacing
	# 「DEEP」と「LINE」のあいだに、上から一本の糸。先に小さな針。
	var drop := _ease(clampf((intro - 0.15) / 1.1, 0, 1))
	var end_y := lerpf(-4.0, base + 8.0, drop)
	logo.draw_line(Vector2(gap_x, -2), Vector2(gap_x, end_y), Color(AMBER, 0.55), 0.6, true)
	if drop > 0.98:
		var hook := Vector2(gap_x, end_y)
		logo.draw_arc(hook + Vector2(-2.6, 0), 2.6, 0.0, PI, 16, Color(AMBER, 0.8), 0.7, true)
		logo.draw_line(hook + Vector2(-5.2, 0), hook + Vector2(-5.2, -1.6), Color(AMBER, 0.8), 0.7, true)
	# 小見出しの前の細い線。
	var a := _ease(clampf((intro - 0.85) / 0.6, 0, 1))
	logo.draw_line(Vector2(36, 79.5), Vector2(36 + 16 * a, 79.5), Color(AMBER, 0.8 * a), 0.6, true)


func _draw_back() -> void:
	var t := elapsed
	# 水平線の向こうの、かすんだ岬。
	var far := PackedVector2Array([Vector2(0, HORIZON + 1), Vector2(0, HORIZON - 7), Vector2(26, HORIZON - 9), Vector2(58, HORIZON - 6), Vector2(96, HORIZON - 4), Vector2(140, HORIZON - 2), Vector2(170, HORIZON + 1)])
	back.draw_colored_polygon(far, Color(0.42, 0.32, 0.42, 0.55))
	var near := PackedVector2Array([Vector2(0, HORIZON + 1), Vector2(0, HORIZON - 4), Vector2(40, HORIZON - 3), Vector2(80, HORIZON + 1)])
	back.draw_colored_polygon(near, Color(0.25, 0.20, 0.30, 0.7))
	# 日の照り返し：水面のすぐ下で、細かくきらめく。
	for i in 4:
		var y := HORIZON + 2.5 + i * 2.6
		var w := 30.0 - i * 6.0
		for j in 5:
			var x := SUN.x - w + fposmod(j * 13.7 + i * 5.3 + t * (1.5 + i * 0.4), w * 2.0)
			var len := 2.5 + fposmod(j * 7.1 + i, 4.0)
			var a := (0.30 - i * 0.06) * (0.5 + 0.5 * sin(t * 1.3 + j * 2.1 + i))
			back.draw_line(Vector2(x - len, y), Vector2(x + len, y), Color(1.0, 0.86, 0.66, a), 0.6, true)
	# ふかい所の、かすかな光（クラゲ）。
	for c in creatures:
		if c.node.sprite_frames == Sheet.frames("jellyfish"):
			var p: Vector2 = c.node.position
			back.draw_texture_rect(glow(), Rect2(p - Vector2(22, 22), Vector2(44, 44)), false, Color(0.4, 0.9, 0.95, 0.10 + 0.04 * sin(t * 0.8)))
	# マリンスノー：ゆっくり沈む細かい粒。
	for s in snow:
		var y := HORIZON + 8.0 + fposmod(s.y + t * (2.0 + s.z * 2.5), H - HORIZON + 10.0)
		var x := s.x + sin(t * 0.3 + s.w) * 3.0
		var depth := clampf((y - HORIZON) / 140.0, 0, 1)
		back.draw_circle(Vector2(x, y), 0.45 + s.z * 0.35, Color(0.75, 0.88, 0.95, (0.10 + s.z * 0.22) * (1.0 - depth * 0.5)), true)


func _draw_front() -> void:
	var t := elapsed
	var shown := _ease(clampf((intro - 0.9) / 0.8, 0, 1)) * (1.0 - _ease(clampf(depart / 0.35, 0, 1)))
	# 波紋。
	for ripple in water_ripples:
		for j in 2:
			var phase: float = clampf(ripple.t - j * 0.16, 0, 1)
			front.draw_set_transform(ripple.p, 0, Vector2(1, 0.45 if ripple.p.y < HORIZON + 6 else 1.0))
			front.draw_arc(Vector2.ZERO, 3 + phase * 24, 0, TAU, 48, Color(0.9, 0.95, 1.0, (1 - ease(phase, 0.6)) * 0.4), 0.7, true)
	front.draw_set_transform(Vector2.ZERO)
	var bob := sin(elapsed * 0.9) * 0.6
	var tip := ROD_TIP + Vector2(0, bob)
	# 竿（影絵の人の手から）。
	var hand := BOAT + Vector2(9, -18 + bob)
	var rod := PackedVector2Array()
	for i in 7:
		var k := i / 6.0
		rod.append(hand.lerp(tip, k) + Vector2(0, -sin(k * PI * 0.8) * 1.4))
	front.draw_polyline(rod, Color("#0a0d1a"), 0.8, true)
	# 船尾の小さなランプ。ほんの少しゆらぐ。
	var lamp := BOAT + Vector2(-25, -9 + bob)
	var flicker := 0.85 + 0.1 * sin(t * 2.3) + 0.05 * sin(t * 5.1)
	front.draw_line(lamp + Vector2(0, 1), lamp + Vector2(0, 6), Color("#0a0d1a"), 0.7, true)
	front.draw_texture_rect(glow(), Rect2(lamp - Vector2(20, 16), Vector2(40, 32)), false, Color(1.0, 0.70, 0.36, 0.38 * flicker))
	front.draw_circle(lamp, 1.1, Color(1.0, 0.88, 0.62, flicker), true)
	if shown <= 0.0:
		return
	# 糸：竿の先から少したるんで水に入り、水の中ではルアーまで。
	var entry := Vector2(tip.x + 9, HORIZON + sin((tip.x + 9) * 0.045 + t * 0.55) * 0.8)
	var target := lure
	var drop := _ease(clampf((intro - 0.9) / 0.9, 0, 1))
	target = entry.lerp(lure, drop)
	var air := PackedVector2Array()
	for i in 13:
		var k := i / 12.0
		var p := tip.lerp(entry, k)
		p.y += sin(k * PI) * 2.0
		air.append(p)
	front.draw_polyline(air, Color(0.95, 0.90, 0.82, 0.55 * shown), 0.55, true)
	var water := PackedVector2Array()
	var bend := Vector2(-6.0 + sin(t * 0.35) * 2.0, 0)
	for i in 17:
		var k := i / 16.0
		water.append(entry.lerp(target, k) + bend * sin(k * PI))
	front.draw_polyline(water, Color(0.80, 0.92, 1.0, 0.36 * shown), 0.5, true)
	# 糸が水に入るところの、小さな輪。
	var ring := fposmod(t * 0.35, 1.0)
	front.draw_set_transform(entry, 0, Vector2(1, 0.3))
	front.draw_arc(Vector2.ZERO, 2 + ring * 9, 0, TAU, 32, Color(1, 0.95, 0.88, (1 - ring) * 0.4 * shown), 0.6, true)
	front.draw_set_transform(Vector2.ZERO)
	# ルアー：小さな雫と、その光。
	var lp := target + Vector2(sin(t * 0.8) * 0.6, sin(t * 1.1) * 0.8)
	front.draw_texture_rect(glow(), Rect2(lp - Vector2(13, 13), Vector2(26, 26)), false, Color(1.0, 0.82, 0.55, 0.22 * shown))
	var drop_shape := PackedVector2Array()
	for i in 14:
		var a := i / 13.0 * TAU
		var r := 2.2
		drop_shape.append(lp + Vector2(sin(a) * r * 0.75, -cos(a) * r * (1.4 if cos(a) > 0 else 1.0)))
	front.draw_colored_polygon(drop_shape, Color(LURE, shown))
	front.draw_circle(lp + Vector2(-0.6, -0.8), 0.6, Color(1, 1, 1, 0.9 * shown), true)
	# 選んでいる項目の下に、左からのびる細い線。
	var item := menu.selected_item()
	if item != null:
		var r := Rect2(item.position + menu.position, item.size)
		var w := menu.text_width(menu.index) * _ease(underline)
		var y := r.end.y - 3.0
		var a := shown * ui.modulate.a * menu.modulate.a
		Widgets.hgradient(front, Rect2(r.position.x + 1, y, w, 0.6), Color(AMBER, 0.85 * a), Color(AMBER, 0.15 * a))


# 動き -------------------------------------------------------------------------

static func _ease(k: float) -> float:
	# なめらかに出て、なめらかに止まる。
	return k * k * k * (k * (k * 6.0 - 15.0) + 10.0)


func _lure_target() -> Vector2:
	var item := menu.selected_item()
	if item == null:
		return ROD_TIP + Vector2(10, 60)
	return menu.position + item.position + Vector2(-14, item.size.y * 0.5 + 0.5)


func _process(dt: float) -> void:
	if not visible:
		return
	elapsed += dt
	intro = minf(intro + dt, INTRO_END)
	if departing:
		depart = minf(depart + dt, DEPART_TIME)
	for ripple in water_ripples.duplicate():
		ripple.t += dt
		if ripple.t > 1.2:
			water_ripples.erase(ripple)
	lure = lure.lerp(_lure_target(), 1.0 - exp(-dt * 5.0))
	if _underline_for != menu.index:
		_underline_for = menu.index
		underline = 0.0
	underline = minf(underline + dt / 0.45, 1.0)
	for c in creatures:
		var s: AnimatedSprite2D = c.node
		var o: Vector2 = c.origin
		var ph: float = c.phase
		if c.speed > 0.0:
			var span := W + 300.0
			s.position.x = fposmod(o.x + 150.0 + elapsed * c.speed, span) - 150.0
			s.position.y = o.y + sin(elapsed * 0.25 + ph) * 2.0
		elif s.sprite_frames == Sheet.frames("jellyfish"):
			s.position = o + Vector2(sin(elapsed * 0.12) * 6.0, sin(elapsed * 0.3) * 4.0)
		else:
			# 船はゆっくり揺れる。
			s.position.y = o.y + sin(elapsed * 0.9) * 0.6
			s.rotation = sin(elapsed * 0.7 + 0.4) * 0.015
	_apply()


func _apply() -> void:
	sea_material.set_shader_parameter("t", elapsed)
	var leave := _ease(clampf(depart / DEPART_TIME, 0, 1))
	world.scale = Vector2.ONE * (1.0 + 0.45 * leave)
	sea_material.set_shader_parameter("cam", 0.0)
	veil.color.a = 1.0 - _ease(clampf(intro / 1.0, 0, 1))
	ui.modulate.a = 1.0 - _ease(clampf(depart / 0.35, 0, 1))
	root.modulate.a = 1.0 - _ease(clampf((depart - 0.6) / (DEPART_TIME - 0.6), 0, 1))
	var head := _ease(clampf((intro - 0.85) / 0.6, 0, 1))
	subtitle.modulate.a = head
	tagline.modulate.a = _ease(clampf((intro - 1.05) / 0.6, 0, 1))
	menu.modulate.a = _ease(clampf((intro - 1.15) / 0.55, 0, 1))
	menu.position.y = 156 + (1.0 - menu.modulate.a) * 4.0
	footer.modulate.a = _ease(clampf((intro - 1.35) / 0.5, 0, 1))
	back.queue_redraw()
	front.queue_redraw()
	logo.queue_redraw()


# 入力 -------------------------------------------------------------------------

func _on_root_input(event: InputEvent) -> void:
	if not (event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT):
		return
	intro = INTRO_END
	if event.position.y > HORIZON - 2 and not guide.visible and water_ripples.size() < 12:
		water_ripples.append({"p": event.position, "t": 0.0})


func _input(event: InputEvent) -> void:
	if not visible or departing:
		return
	if event is InputEventKey and event.echo:
		get_viewport().set_input_as_handled()
		return
	if event.is_action_pressed("action") or event.is_action_pressed("ui_accept"):
		if intro < INTRO_END:
			intro = INTRO_END
		elif guide.visible:
			_close_guide()
		else:
			menu.activate()
	elif event.is_action_pressed("ui_cancel"):
		_close_guide()
	elif event.is_action_pressed("ui_up") or event.is_action_pressed("ui_down"):
		if not guide.visible:
			menu.move(-1 if event.is_action_pressed("ui_up") else 1)
	else:
		return
	get_viewport().set_input_as_handled()


func _refresh_collection() -> void:
	var text := Game.t("dex") + "  " + Game.t("dex_lead", {"n": Game.dex.size(), "m": Game.fish.size()})
	if Game.best_depth > 0:
		text += "    ·    " + Game.t("best_short", {"n": Game.best_depth})
	collection.text = text


func show_menu() -> void:
	departing = false
	depart = 0.0
	intro = 0.5
	_refresh_collection()
	visible = true
	_close_guide()
	menu.set_text(0, _start_text())
	menu.select(0)
	lure = _lure_target()
	_apply()


func _close_guide() -> void:
	guide.hide()


func _show_guide() -> void:
	if departing:
		return
	intro = INTRO_END
	guide.show()
	guide.modulate.a = 0.0
	guide_panel.position.y = 36
	var tween := create_tween().set_parallel(true).set_trans(Tween.TRANS_CUBIC).set_ease(Tween.EASE_OUT)
	tween.tween_property(guide, "modulate:a", 1.0, 0.3)
	tween.tween_property(guide_panel, "position:y", 30.0, 0.4)


func _begin() -> void:
	if departing or guide.visible:
		return
	departing = true
	depart = 0.0
	intro = INTRO_END
	get_tree().create_timer(DEPART_TIME).timeout.connect(func():
		if departing:
			hide()
			started.emit())


## 文字だけの静かなメニュー。選んでいる字は明るく、下に線。マウスを重ねても選べる。
class TitleMenu extends Control:
	signal chosen(index: int)
	var items: Array[Button] = []
	var index := 0
	const ROW := 26.0

	func _init() -> void:
		mouse_filter = Control.MOUSE_FILTER_IGNORE

	func add(text_: String) -> Button:
		var b := Button.new()
		b.flat = true
		b.focus_mode = Control.FOCUS_NONE
		b.alignment = HORIZONTAL_ALIGNMENT_LEFT
		var empty := StyleBoxEmpty.new()
		for state in ["normal", "hover", "pressed", "disabled", "focus", "hover_pressed"]:
			b.add_theme_stylebox_override(state, empty)
		var i := items.size()
		b.position = Vector2(0, i * ROW)
		b.size = Vector2(size.x, ROW - 4)
		b.mouse_entered.connect(func(): select(i))
		b.pressed.connect(func(): chosen.emit(i))
		items.append(b)
		add_child(b)
		set_text(i, text_)
		select(index)
		return b

	func set_text(i: int, text_: String) -> void:
		var b := items[i]
		b.text = text_
		# 長い言葉（ロシア語など）は、字を少し小さくして収める。
		var font_size := 15 if i == 0 else 13
		var f := TitleScreen.face("Medium" if i == 0 else "Medium", 1)
		while font_size > 10 and f.get_string_size(text_, HORIZONTAL_ALIGNMENT_LEFT, -1, font_size).x > size.x - 4:
			font_size -= 1
		b.add_theme_font_override("font", f)
		b.add_theme_font_size_override("font_size", font_size)

	func text_width(i: int) -> float:
		var b := items[i]
		return b.get_theme_font("font").get_string_size(b.text, HORIZONTAL_ALIGNMENT_LEFT, -1, b.get_theme_font_size("font_size")).x

	func selected_item() -> Button:
		return null if items.is_empty() else items[index]

	func select(i: int) -> void:
		if items.is_empty():
			return
		index = posmod(i, items.size())
		for k in items.size():
			var c := Color("#fbf6ee") if k == index else Color(0.62, 0.71, 0.80, 0.78)
			for state in ["font_color", "font_hover_color", "font_pressed_color", "font_hover_pressed_color", "font_focus_color"]:
				items[k].add_theme_color_override(state, c)

	func move(d: int) -> void:
		select(index + d)

	func activate() -> void:
		if not items.is_empty():
			chosen.emit(index)
