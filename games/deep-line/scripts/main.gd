extends Node2D
## ディープラインの1回の釣り：水の上で投げる → 潜る → 掛ける → 引き上げる → 結果。
## 海面が y = 0、下が深い。1 m = 8 px。画面は 480×270。海は横にも長く、港から西へ海藻の森・
## 海底火山、東へサンゴ礁・沈没船・大海溝と続く（data/areas.json）。海図を買うと、船でそこへ行ける。
## 海の中では、船のいる場所の中だけを動ける。
## 引き上げのとちゅうで、不意に「合わせ」の輪が出る（回る針が金の当たりに来たときに押す）。
##
## 開発用（コマンドラインの -- のあと）：
##   --state=charge|dive|bite|reel|ring|land|result|shop|dex|sail|sailing（--to=reef）  --depth=60  --x=300（船からの横の距離 m）
##   --fish=tuna  --time=night  --month=8  --moon=full|new  --chart=2  --reel=6  --seed=1
##   --seen=all（どの場所も行ったことにする）  --dex=all（図鑑を全部うめる）
##   --shot=out.png（少し待って画面を保存して終わる。待つ秒は --shot-time=0.3）  --fresh（記録を消して始める）

enum State { SURFACE, CHARGE, CAST, DIVE, HOOK, REEL, LAND, RESULT, PANEL, SAIL }

const PX := 8.0
const W := 480.0
const H := 270.0
## 沈む・のぼる速さ（m/秒）。深いほど速い（2000 m まで行けるように）。↓ で、もっと速く沈む。
const SINK := 6.0
const RISE := 12.0
const STEER := 170.0
const HOOK_WINDOW := 0.6
## 港での船の位置（世界の px）。船が動くと boat_x が変わる。
const BOAT_X := 150.0
## 船を走らせる、いちばん速い速さ（px/秒）。
const SAIL_SPEED := 900.0

var state := State.SURFACE
var random := RandomNumberGenerator.new()
var time_of_day := "day"

var ui: GameUI
var camera: Camera2D
var ocean: ColorRect
var dark: ColorRect
var post: ColorRect
var world: Node2D
var seabed: Seabed
var lines: Node2D
var boat: AnimatedSprite2D
var angler: AnimatedSprite2D
var lure: AnimatedSprite2D
var gulls: Array[AnimatedSprite2D] = []
var clouds: Array[Sprite2D] = []

var fishes: Array[FishActor] = []
var jellies: Array[Jelly] = []
var snow: Array[Vector3] = []
var splash: Array[Dictionary] = []
var bubbles: Array[Dictionary] = []
var ripples: Array[Dictionary] = []
## 手前のぼけた光の玉（HD-2D の奥行き）。x, y（画面）, 大きさ, 明るさ。
var bokeh: Array[Vector4] = []
var bokeh_layer: Node2D
## 暗さの上に、足し算で描く光（噴き出し口・光る植物・光る生きもの）。
var light_layer: Node2D
var glow: Sprite2D
var soft: Texture2D
var shake := 0.0
var flash := 0.0
var flash_color := Color.WHITE
var blur_all := 0.0
var blur_shown := 0.0
var focus_y := 0.68
var zone_id := ""
var area_tint := Color("#8fd3f0")
var darkness_now := 0.0
var bubble_timer := 0.0
var fight_timer := 0.0

var lure_pos := Vector2(BOAT_X, -30)
var boat_x := BOAT_X
var sail_to_x := BOAT_X
var sail_speed := 0.0
var wake_timer := 0.0
## 船のいる場所。
var spot: Dictionary
## 合わせの輪：出ているか・針の角度・当たりの始まりと大きさ（度）・回った数・次に出るまで。
var ring_active := false
var ring_angle := 0.0
var ring_from := 0.0
var ring_size := 60.0
var ring_turns := 0.0
var ring_timer := 0.0
## 海の底の砂ぼこり（世界の px）。
var dust: Array[Dictionary] = []
var dust_timer := 0.0
var on_floor := false
var last_x := 0.0
## 一瞬、時間を止める（当たったときの手ごたえ）。
var hitstop := 0.0
## 釣り上げた魚が水面から飛び出す（LAND）の時間と、そのあと出す結果。
var land_t := 0.0
var land_from := Vector2.ZERO
var land_result := []
var land_burst := false
var cast_from := Vector2.ZERO
var cast_to := Vector2.ZERO
var cast_t := 0.0
var power := 0.0
var power_dir := 1.0
var steer_target := -1.0
var pointer_down := false
var reel_held := false
var stun := 0.0
var hooked: FishActor
var hook_timer := 0.0
var model: ReelModel
var spawn_timer := 0.0
var limit_told := false
var signal_told := false
var lights_told := false
var wall_told := false
var hot_told := false
var area_id := ""
var jelly_timer := 0.0
var clock := 0.0
var _shot := ""
var _shot_timer := 1.6


func _ready() -> void:
	var args := _args()
	if args.has("seed"):
		random.seed = int(args.seed)
	else:
		random.randomize()
	if args.has("fresh"):
		Game.reset()
	time_of_day = args.get("time", Game.time_of_day())
	_shot = args.get("shot", "")
	_shot_timer = float(args.get("shot-time", "1.6"))
	# 場面から始めたり画面を保存したりする開発用の起動では、記録を書かない。
	if args.has("state") or args.has("shot"):
		Game.no_save = true
	if args.get("seen", "") == "all":
		for area in Game.areas:
			Game.seen_areas[area.id] = true
	if args.get("dex", "") == "all":
		for entry in Game.fish:
			Game.dex[entry.id] = {"count": 1, "best_cm": int(entry.length_cm[1])}
	Game.force_month = int(args.get("month", "0"))
	Game.force_moon = args.get("moon", "")
	for kind in ["chart", "reel", "rod", "line"]:
		if args.has(kind):
			Game.no_save = true
			Game.levels[kind] = clampi(int(args[kind]), 0, Game.upgrades[kind].levels.size() - 1)

	var back := CanvasLayer.new()
	back.layer = -10
	add_child(back)
	ocean = ColorRect.new()
	ocean.size = Vector2(W, H)
	ocean.mouse_filter = Control.MOUSE_FILTER_IGNORE
	ocean.material = ShaderMaterial.new()
	ocean.material.shader = load("res://scripts/ocean.gdshader")
	back.add_child(ocean)
	_set_sky()

	world = Node2D.new()
	add_child(world)
	camera = Camera2D.new()
	camera.position = Vector2(W / 2, -60)
	world.add_child(camera)
	_moor(Game.area_by_id.harbor)
	seabed = Seabed.new()
	world.add_child(seabed)
	seabed.build(random)
	_make_surface()

	lines = Node2D.new()
	lines.z_index = 5
	lines.draw.connect(_draw_lines)
	world.add_child(lines)
	lure = AnimatedSprite2D.new()
	lure.sprite_frames = Sheet.frames("lure")
	lure.play("shine")
	lure.z_index = 6
	world.add_child(lure)
	# ルアーの光（足し算でにじむ。深いほど大きく見える）。
	glow = Sprite2D.new()
	glow.texture = _soft_texture()
	glow.z_index = 5
	var glow_mat := CanvasItemMaterial.new()
	glow_mat.blend_mode = CanvasItemMaterial.BLEND_MODE_ADD
	glow.material = glow_mat
	world.add_child(glow)

	var front := CanvasLayer.new()
	front.layer = 5
	add_child(front)
	dark = ColorRect.new()
	dark.size = Vector2(W, H)
	dark.mouse_filter = Control.MOUSE_FILTER_IGNORE
	dark.material = ShaderMaterial.new()
	dark.material.shader = load("res://scripts/dark.gdshader")
	front.add_child(dark)
	var lights_canvas := CanvasLayer.new()
	lights_canvas.layer = 6
	add_child(lights_canvas)
	light_layer = Node2D.new()
	var light_add := CanvasItemMaterial.new()
	light_add.blend_mode = CanvasItemMaterial.BLEND_MODE_ADD
	light_layer.material = light_add
	light_layer.draw.connect(_draw_lights)
	lights_canvas.add_child(light_layer)

	var post_layer := CanvasLayer.new()
	post_layer.layer = 8
	add_child(post_layer)
	post = ColorRect.new()
	post.size = Vector2(W, H)
	post.mouse_filter = Control.MOUSE_FILTER_IGNORE
	post.material = ShaderMaterial.new()
	post.material.shader = load("res://scripts/fx/post.gdshader")
	post_layer.add_child(post)

	# 手前のぼけた光の玉は、ぼかしの上（UI の下）に足し算で描く。
	soft = _soft_texture()
	var bokeh_canvas := CanvasLayer.new()
	bokeh_canvas.layer = 9
	add_child(bokeh_canvas)
	bokeh_layer = Node2D.new()
	var add := CanvasItemMaterial.new()
	add.blend_mode = CanvasItemMaterial.BLEND_MODE_ADD
	bokeh_layer.material = add
	bokeh_layer.draw.connect(_draw_bokeh)
	bokeh_canvas.add_child(bokeh_layer)
	for i in 14:
		bokeh.append(Vector4(random.randf() * W, random.randf() * H * 3.0, random.randf_range(6.0, 20.0), random.randf_range(0.04, 0.12)))

	ui = GameUI.new()
	add_child(ui)
	ui.cast_pressed.connect(_charge)
	ui.cast_released.connect(_release)
	ui.shop_opened.connect(func(): _open_panel("shop"))
	ui.dex_opened.connect(func(): _open_panel("dex"))
	ui.reel_button.connect(func(down): reel_held = down)
	ui.surface_pressed.connect(_back_to_surface)
	ui.result_closed.connect(func():
		blur_all = 0.0
		_back_to_surface())
	ui.sail_opened.connect(func(): _open_panel("sail"))
	ui.sail_chosen.connect(_sail_to)
	ui.reel_button.connect(func(down):
		if down and ring_active:
			_ring_press())
	ui.panel_closed.connect(func():
		blur_all = 0.0
		_to_surface_idle())

	ui.set_time(time_of_day)
	for i in 120:
		snow.append(Vector3(random.randf() * W, random.randf() * 2000.0, random.randf()))
	_to_surface_idle()
	_dev_start(args)


func _args() -> Dictionary:
	var result := {}
	for arg in OS.get_cmdline_user_args():
		if arg.begins_with("--"):
			var parts := arg.substr(2).split("=", true, 1)
			result[parts[0]] = parts[1] if parts.size() > 1 else "1"
	return result


func _dev_start(args: Dictionary) -> void:
	var x_m := float(args.get("x", "11"))
	_moor(Game.area_at(x_m))
	var at := Vector2(Seabed.to_px(x_m), float(args.get("depth", "30")) * PX)
	at.y = minf(at.y, Seabed.floor_y(at.x) - 4.0)
	var depth := at.y / PX
	match args.get("state", ""):
		"dive":
			_start_dive(at)
		"charge":
			_charge()
			power = float(args.get("power", "0.7"))
			power_dir = 0.0
		"bite":
			var entry: Dictionary = Game.fish_by_id.get(args.get("fish", "mackerel"), Game.fish[0])
			_start_dive(at)
			_on_bite(_spawn_fish(entry, lure_pos))
			hook_timer = 99.0
		"reel":
			var entry: Dictionary = Game.fish_by_id.get(args.get("fish", "mackerel"), Game.fish[0])
			_start_dive(at)
			var actor := _spawn_fish(entry, lure_pos)
			_on_bite(actor)
			_start_reel()
		"ring":
			var entry: Dictionary = Game.fish_by_id.get(args.get("fish", "mackerel"), Game.fish[0])
			_start_dive(at)
			_on_bite(_spawn_fish(entry, lure_pos))
			_start_reel()
			ring_timer = 1.2
		"land":
			var entry: Dictionary = Game.fish_by_id.get(args.get("fish", "sea-bream"), Game.fish[0])
			_start_dive(Vector2(at.x, 8.0))
			_on_bite(_spawn_fish(entry, lure_pos))
			_start_reel()
			_caught()
		"sail":
			_open_panel("sail")
		"sailing":
			_sail_to(args.get("to", "reef"))
		"result":
			var entry: Dictionary = Game.fish_by_id.get(args.get("fish", "sea-bream"), Game.fish[0])
			state = State.RESULT
			ui.mode("none")
			blur_all = 1.0
			var length := Spawner.length_of(entry, random)
			ui.show_result(entry, length, true, Game.sell_price(entry.id, length))
		"shop":
			_open_panel("shop")
		"dex":
			_open_panel("dex")


# 水の上 -----------------------------------------------------------------------

## まるくやわらかな光（真ん中が明るく、ふちへ消える）。
func _soft_texture() -> Texture2D:
	if soft:
		return soft
	var gradient := Gradient.new()
	gradient.set_color(0, Color(1, 1, 1, 1))
	gradient.set_color(1, Color(1, 1, 1, 0))
	gradient.add_point(0.35, Color(1, 1, 1, 0.45))
	var texture := GradientTexture2D.new()
	texture.gradient = gradient
	texture.fill = GradientTexture2D.FILL_RADIAL
	texture.fill_from = Vector2(0.5, 0.5)
	texture.fill_to = Vector2(1.0, 0.5)
	texture.width = 64
	texture.height = 64
	return texture


func _set_sky() -> void:
	var skies := {
		"morning": [Color("#f0a07a"), Color("#ffe0b0")],
		"day": [Color("#3b82c4"), Color("#c8f0ff")],
		"evening": [Color("#4a2a80"), Color("#f07a44")],
		"night": [Color("#0b0e1a"), Color("#1b2a5c")],
	}
	var sky: Array = skies[time_of_day]
	ocean.material.set_shader_parameter("sky_top", sky[0])
	ocean.material.set_shader_parameter("sky_bottom", sky[1])
	if time_of_day == "night":
		ocean.material.set_shader_parameter("water_0", Color("#1a3a5a"))
		ocean.material.set_shader_parameter("water_50", Color("#13284a"))
	elif time_of_day == "evening":
		ocean.material.set_shader_parameter("water_0", Color("#3a7a9a"))
	# 太陽（夜は月）の位置と色、星、遠くの島の色。
	var suns := {
		"morning": [Vector2(70, -9.5), Color("#ffd8a0"), 8.0, Color("#c88a8a")],
		"day": [Vector2(390, -17.0), Color("#fff6d8"), 7.0, Color("#5f8fb8")],
		"evening": [Vector2(420, -8.0), Color("#ffb070"), 9.0, Color("#6a3a6a")],
		"night": [Vector2(380, -16.0), Color("#c8d8ff"), 5.0, Color("#1a2440")],
	}
	var s: Array = suns[time_of_day]
	ocean.material.set_shader_parameter("sun", s[0])
	ocean.material.set_shader_parameter("sun_color", s[1])
	ocean.material.set_shader_parameter("sun_size", s[2])
	ocean.material.set_shader_parameter("island", s[3])
	ocean.material.set_shader_parameter("stars", 1.0 if time_of_day == "night" else 0.0)
	ocean.material.set_shader_parameter("ray_strength", 0.35 if time_of_day == "night" else 1.0)


func _make_surface() -> void:
	for i in 4:
		var cloud := Sprite2D.new()
		cloud.texture = Sheet.still("cloud")
		cloud.position = Vector2(random.randf_range(0, W), random.randf_range(-150, -95))
		cloud.modulate = Color(1, 1, 1, 0.9) if time_of_day != "night" else Color("#4a5468")
		world.add_child(cloud)
		clouds.append(cloud)
	for i in 3:
		var gull := AnimatedSprite2D.new()
		gull.sprite_frames = Sheet.frames("gull")
		gull.play("fly")
		gull.position = Vector2(random.randf_range(0, W), random.randf_range(-130, -80))
		gull.visible = time_of_day != "night"
		world.add_child(gull)
		gulls.append(gull)
	boat = AnimatedSprite2D.new()
	boat.sprite_frames = Sheet.frames("boat")
	boat.play("bob")
	boat.position = Vector2(boat_x, -6)
	boat.z_index = 2
	world.add_child(boat)
	angler = AnimatedSprite2D.new()
	angler.sprite_frames = Sheet.frames("angler")
	angler.play("idle")
	angler.position = Vector2(boat_x + 2, -26)
	angler.z_index = 3
	world.add_child(angler)


## 竿の先（世界の px）。
func _rod_tip() -> Vector2:
	return Vector2(boat_x + 22, -34)


## 船をその場所に止める（すぐに。開発用と、着いたとき）。
func _moor(area: Dictionary) -> void:
	spot = area
	if ui:
		ui.set_spot(area)
	boat_x = Seabed.to_px(Game.spot_of(area))
	sail_to_x = boat_x
	sail_speed = 0.0


## 船で、ほかの場所へ行く。
func _sail_to(id: String) -> void:
	var area: Dictionary = Game.area_by_id[id]
	blur_all = 0.0
	if area == spot or not Game.area_open(area):
		_to_surface_idle()
		return
	state = State.SAIL
	sail_to_x = Seabed.to_px(Game.spot_of(area))
	sail_speed = 0.0
	ui.mode("sail")
	angler.play("idle")


func _sail(dt: float) -> void:
	var dist := sail_to_x - boat_x
	var dir := signf(dist)
	# だんだん速くなり、着く前にゆっくりになる。
	sail_speed = minf(SAIL_SPEED, minf(sail_speed + 500.0 * dt, absf(dist) * 1.6 + 30.0))
	boat_x += dir * minf(absf(dist), sail_speed * dt)
	wake_timer -= dt
	if wake_timer <= 0.0:
		wake_timer = 0.05
		_add_splash(Vector2(boat_x - dir * 30.0, 0), 2)
		ripples.append({"p": Vector2(boat_x - dir * 26.0, 0), "t": 0.6})
	ui.set_place(Seabed.to_m(boat_x), Game.floor_at(Seabed.to_m(boat_x)))
	if absf(sail_to_x - boat_x) < 0.5:
		_moor(Game.area_at(Seabed.to_m(sail_to_x)))
		var first := Game.see_area(spot.id)
		ui.zone_banner(Game.pick(spot.name), Game.pick(spot.lead))
		if first:
			ui.toast(Game.t("new_area", {"area": Game.pick(spot.name)}), 2.6)
			_flash(Color(spot.tint), 0.25)
		_to_surface_idle()


func _to_surface_idle() -> void:
	state = State.SURFACE
	ring_active = false
	ui.set_ring(false)
	lure_pos = _rod_tip() + Vector2(6, 10)
	angler.play("idle")
	ui.mode("surface")
	ui.set_power(-1.0)
	zone_id = ""


func _charge() -> void:
	if state != State.SURFACE:
		return
	state = State.CHARGE
	power = 0.0
	power_dir = 1.0
	angler.play("charge")
	ui.mode("charge")


func _release() -> void:
	if state != State.CHARGE:
		return
	state = State.CAST
	angler.play("cast")
	ui.set_power(-1.0)
	shake = maxf(shake, 1.5)
	cast_from = _rod_tip()
	cast_to = Vector2(lerpf(boat_x + 70, boat_x + W - 180, power), 0)
	cast_t = 0.0


func _start_dive(at: Vector2) -> void:
	state = State.DIVE
	lure_pos = at
	steer_target = -1.0
	limit_told = false
	wall_told = false
	hot_told = false
	area_id = spot.id
	_clear_sea()
	angler.play("reel")
	ui.mode("dive")
	_add_splash(Vector2(at.x, 0))
	ripples.append({"p": Vector2(at.x, 0), "t": 0.0})


func _clear_sea() -> void:
	for f in fishes:
		if is_instance_valid(f):
			f.queue_free()
	fishes.clear()
	for j in jellies:
		j.queue_free()
	jellies.clear()


## クラゲ：ルアーのまわり（画面の外）に、ときどき出す。浅い所と中層だけ。
func _jellies(dt: float) -> void:
	jelly_timer -= dt
	if jelly_timer > 0.0:
		return
	jelly_timer = 0.6
	var view := _view()
	for j in jellies.duplicate():
		if not view.grow(H).has_point(j.position):
			jellies.erase(j)
			j.queue_free()
	if jellies.size() >= 5 or lure_pos.y < 12 * PX or lure_pos.y > 300 * PX:
		return
	if random.randf() < 0.5:
		var p := Vector2(random.randf_range(view.position.x - 60, view.end.x + 60), lure_pos.y + random.randf_range(H * 0.6, H * 1.1))
		if p.y > Seabed.floor_y(p.x) - 30.0:
			return
		var jelly := Jelly.new()
		jelly.position = p
		jelly.setup(random)
		world.add_child(jelly)
		jellies.append(jelly)


## いま画面に見えている所（世界の px）。
func _view() -> Rect2:
	return Rect2(camera.position - Vector2(W, H) / 2.0, Vector2(W, H))


func _back_to_surface() -> void:
	if hooked and is_instance_valid(hooked):
		hooked.queue_free()
	hooked = null
	model = null
	_clear_sea()
	_to_surface_idle()


func _open_panel(name: String) -> void:
	state = State.PANEL
	ui.mode("none")
	blur_all = 1.0
	if name == "shop":
		ui.show_shop()
	elif name == "sail":
		ui.show_sail(spot.id)
	else:
		ui.show_dex()


# 入力 -------------------------------------------------------------------------

func _unhandled_input(event: InputEvent) -> void:
	# 指でさわったときも、Godot がマウスの出来事に置きかえて届ける（二重に数えないよう、マウスだけ見る）。
	if event is InputEventMouseButton and event.button_index == MOUSE_BUTTON_LEFT:
		pointer_down = event.pressed
		_on_pointer(event.pressed, event.position)
	elif event is InputEventMouseMotion and pointer_down:
		if state == State.DIVE:
			steer_target = event.position.x
	elif event.is_action_pressed("action"):
		_on_action(true)
	elif event.is_action_released("action"):
		_on_action(false)


func _on_pointer(pressed: bool, at: Vector2) -> void:
	match state:
		State.SURFACE:
			if pressed:
				_charge()
		State.CHARGE:
			if not pressed:
				_release()
		State.DIVE:
			steer_target = at.x if pressed else -1.0
		State.HOOK:
			if pressed:
				_start_reel()
		State.REEL:
			if pressed and ring_active:
				_ring_press()


func _on_action(pressed: bool) -> void:
	match state:
		State.SURFACE:
			# えらぶ窓で「投げる」のときだけ、長押しで投げる。ほかは、それを開く。
			if pressed:
				if ui.surface_index() == 0:
					_charge()
				else:
					ui.activate_surface()
		State.CHARGE:
			if not pressed:
				_release()
		State.HOOK:
			if pressed:
				_start_reel()
		State.REEL:
			if pressed and ring_active:
				_ring_press()


func _reeling() -> bool:
	return Input.is_action_pressed("action") or pointer_down or reel_held


# 毎フレーム -------------------------------------------------------------------

func _process(dt: float) -> void:
	clock += dt
	if hitstop > 0.0:
		# 時間が止まっているあいだも、揺れと光だけは動かす。
		hitstop -= dt
		_update_world(dt * 0.05)
		return
	match state:
		State.CHARGE:
			power += power_dir * dt * 1.1
			if power >= 1.0 or power <= 0.0:
				power_dir = -power_dir
				power = clampf(power, 0.0, 1.0)
			ui.set_power(power, _to_screen(angler.position + Vector2(0, -34)))
		State.CAST:
			cast_t += dt / 0.75
			var p := clampf(cast_t, 0.0, 1.0)
			lure_pos = cast_from.lerp(cast_to, p) + Vector2(0, -sin(p * PI) * 60.0)
			if cast_t >= 1.0:
				_start_dive(Vector2(cast_to.x, 2.0))
		State.DIVE:
			_dive(dt)
		State.HOOK:
			_hook(dt)
		State.REEL:
			_reel(dt)
		State.SAIL:
			_sail(dt)
		State.LAND:
			_land(dt)
	_update_world(dt)
	if _shot != "":
		_shot_timer -= dt
		if _shot_timer <= 0.0:
			get_viewport().get_texture().get_image().save_png(_shot)
			get_tree().quit()


func _dive(dt: float) -> void:
	var max_y := Game.stat("reel") * PX
	var depth_now := lure_pos.y / PX
	if stun > 0.0:
		stun -= dt
		lure_pos.y -= 40.0 * dt
	else:
		var steer := Input.get_axis("steer_left", "steer_right")
		var want_x := lure_pos.x
		if steer != 0.0:
			want_x += steer * STEER * dt
		elif steer_target >= 0.0:
			# 指で押した所（画面の x）へ向かう。
			want_x = move_toward(lure_pos.x, steer_target + camera.position.x - W / 2.0, STEER * dt)
		_move_x(want_x)
		if Input.is_action_pressed("reel_up") or reel_held:
			lure_pos.y -= (RISE + depth_now * 0.12) * PX * dt
		else:
			var fast := 3.0 if Input.is_action_pressed("sink") else 1.0
			lure_pos.y = minf(max_y, lure_pos.y + (SINK + depth_now * 0.08) * fast * PX * dt)
	# 熱水の噴き出し口の上は、はじき上げられる。
	if seabed.in_vent(lure_pos):
		lure_pos.y -= 70.0 * dt
		shake = maxf(shake, 1.0)
		if not hot_told:
			hot_told = true
			ui.toast(Game.t("hot"), 1.6)
	# 海の底より下へは行けない。
	var floor_px := Seabed.floor_y(lure_pos.x) - 3.0
	var was_floor := on_floor
	on_floor = lure_pos.y >= floor_px - 0.5
	if lure_pos.y > floor_px:
		lure_pos.y = floor_px
	if on_floor and not was_floor:
		# 底に着いた：砂ぼこりが、ぱっと広がる。
		_kick_dust(14, 1.0)
		shake = maxf(shake, 1.2)
	elif on_floor and absf(lure_pos.x - last_x) > 0.05:
		# 底をすべっている：うしろに砂ぼこり。
		dust_timer -= dt
		if dust_timer <= 0.0:
			dust_timer = 0.035
			_kick_dust(2, 0.5, signf(lure_pos.x - last_x))
	last_x = lure_pos.x
	if lure_pos.y >= max_y - 0.5 and not limit_told:
		limit_told = true
		ui.toast(Game.t("depth_limit"))
	if lure_pos.y <= 0.0:
		_back_to_surface()
		return
	var depth := lure_pos.y / PX
	Game.reach(depth)
	ui.set_depth(depth)
	ui.set_place(Seabed.to_m(lure_pos.x), Game.floor_at(Seabed.to_m(lure_pos.x)))
	_track_place(depth)
	# 沈むあいだ、ルアーから泡がのぼる。
	bubble_timer -= dt
	if bubble_timer <= 0.0:
		bubble_timer = random.randf_range(0.15, 0.4)
		bubbles.append({"p": lure_pos + Vector2(random.randf_range(-2, 2), -2), "t": 0.0, "s": random.randf_range(0.6, 1.4)})
	if depth > 150.0 and not signal_told:
		signal_told = true
		ui.toast(Game.t("signal"), 4.0)
	if depth > 1700.0 and not lights_told:
		lights_told = true
		ui.toast(Game.t("lights_below"), 5.0)
	_jellies(dt)
	for jelly in jellies:
		if stun <= 0.0 and jelly.touches(lure_pos):
			stun = 0.5
			shake = maxf(shake, 3.0)
			_flash(Color("#ff9ad8"), 0.35)
			ui.toast(Game.t("shock"), 1.2)
			for f in fishes:
				if is_instance_valid(f) and f.position.distance_to(lure_pos) < 60.0:
					f.flee(lure_pos)
	_spawn(dt)
	var bounds := _view().grow_individual(W * 0.5, H * 0.5, W * 0.5, H * 0.5)
	# 逃げた魚は自分で消える。消えたものは、型つきの配列から erase できないので、ふるい落とす。
	fishes = fishes.filter(func(f): return is_instance_valid(f))
	for f in fishes.duplicate():
		f.update(dt, lure_pos, stun <= 0.0, bounds)
		if f.position.y < camera.position.y - H * 1.5 or f.position.y > camera.position.y + H * 2.5 or absf(f.position.x - camera.position.x) > W * 1.6:
			fishes.erase(f)
			f.queue_free()


## 横に動く。船のいる場所の中だけ（その外へは、船で行く）。ルアーより浅い海の底（がけ）にも、さえぎられる。
func _move_x(want_x: float) -> void:
	if is_equal_approx(want_x, lure_pos.x):
		return
	var lo := Seabed.to_px(float(spot.from) + 3.0)
	var hi := Seabed.to_px(float(spot.to) - 3.0)
	if want_x < lo or want_x > hi:
		want_x = clampf(want_x, lo, hi)
		if not wall_told:
			wall_told = true
			ui.toast(Game.t("tether"), 2.4)
	# 海の底では、地面にそってすべる。ゆるい坂は上れるが、高いがけ（1歩で 3 m より高い）には、さえぎられる。
	var ground := Seabed.floor_y(want_x) - 3.0
	if ground < lure_pos.y:
		if lure_pos.y - ground > 24.0:
			return
		lure_pos.y = ground
	lure_pos.x = want_x


## 深さの帯（たて）が変わったら、見出しを出す。
func _track_place(depth: float) -> void:
	var zone := Game.zone_at(depth)
	if zone.id != zone_id:
		if zone_id != "" or depth > 1.0:
			ui.zone_banner(Game.pick(zone.name), "%d – %d m" % [int(zone.from), int(zone.to)])
		zone_id = zone.id


func _spawn(dt: float) -> void:
	spawn_timer -= dt
	if spawn_timer > 0.0:
		return
	spawn_timer = 0.35
	var near := 0
	for f in fishes:
		if is_instance_valid(f) and absf(f.position.y - lure_pos.y) < H:
			near += 1
	var want := 7 if lure_pos.y < 50 * PX else 6
	if near >= want:
		return
	# 下（これから行く所）か、横から入ってくる。
	var left := camera.position.x - W / 2.0
	var x := left - 24.0 if random.randf() < 0.5 else left + W + 24.0
	var y := lure_pos.y + random.randf_range(-H * 0.4, H * 0.9)
	var depth := y / PX
	if depth < 1.5:
		return
	var ctx := Game.context(Game.area_at(Seabed.to_m(lure_pos.x)).id, time_of_day)
	var entry := Spawner.pick(Game.fish, depth, time_of_day, random, ctx)
	if entry.is_empty():
		return
	if Game.is_item(entry):
		x = random.randf_range(left + 60, left + W - 60)
		y = lure_pos.y + H * 0.8
		if entry.get("rest", "") == "floor":
			y = Seabed.floor_y(x) - 5.0
	var floor_px := Seabed.floor_y(x)
	if y > floor_px - 8.0:
		if not Game.is_item(entry):
			return
		y = floor_px - 5.0
	_spawn_fish(entry, Vector2(x, y))


func _spawn_fish(entry: Dictionary, at: Vector2) -> FishActor:
	var actor := FishActor.new()
	actor.position = at
	actor.setup(entry, Spawner.length_of(entry, random), random)
	actor.floor_y = Seabed.floor_y(at.x)
	if at.x < camera.position.x - W / 2.0:
		actor.dir = 1.0
	elif at.x > camera.position.x + W / 2.0:
		actor.dir = -1.0
	actor._face()
	actor.bit.connect(_on_bite)
	# 大きなものほど奥（小さな魚が手前を泳ぐ）。
	actor.z_index = {"small": 4, "medium": 4, "large": 3, "huge": 2}.get(entry.size, 4)
	world.add_child(actor)
	fishes.append(actor)
	return actor


func _on_bite(actor: FishActor) -> void:
	if state != State.DIVE:
		actor.flee(lure_pos)
		return
	hooked = actor
	# ほかの魚は散っていく。
	for f in fishes:
		if f != actor and is_instance_valid(f) and f.state == FishActor.State.APPROACH:
			f.state = FishActor.State.WANDER
	if actor.is_relic():
		ui.toast(Game.t("found"), 1.2)
		_start_reel()
		return
	state = State.HOOK
	hook_timer = HOOK_WINDOW
	ui.show_bite(true)
	_impact(1, Color.WHITE)
	ui.burst("bite", _to_screen(lure_pos))


func _hook(dt: float) -> void:
	hook_timer -= dt
	if hook_timer <= 0.0:
		ui.show_bite(false)
		ui.toast(Game.t("missed"), 1.4)
		hooked.flee(lure_pos)
		hooked = null
		state = State.DIVE
		ui.mode("dive")


func _start_reel() -> void:
	if hooked == null:
		return
	ui.show_bite(false)
	state = State.REEL
	hooked.hook()
	# 糸は、とどく深さより少しだけ長く出せる（魚に引き出されるぶん。深いほど、引き出される速さに合わせて長く）。
	var reel_max := maxf(Game.stat("reel"), lure_pos.y / PX) + 30.0 * maxf(1.0, lure_pos.y / PX / 150.0)
	var gear := {"reel": reel_max, "rod": Game.stat("rod"), "line": Game.stat("line")}
	model = ReelModel.new(hooked.data, lure_pos.y / PX, gear, random)
	ui.mode("reel")
	ui.set_foe(hooked.data)
	ui.set_hits(model.hits_left, model.hits_needed)
	fight_timer = 0.0
	ring_active = false
	# 合わせの輪は、少したってから不意に出る。
	ring_timer = random.randf_range(1.0, 2.4)
	_impact(2, Color("#fff2b0"))
	ui.burst("hit", _to_screen(lure_pos))


func _reel(dt: float) -> void:
	var outcome: ReelModel.Result
	if ring_active:
		# 輪が出ているあいだは、まわりがゆっくりになる。
		outcome = model.step(dt * 0.15, false)
		ring_angle = fposmod(ring_angle + model.ring_speed() * 360.0 * dt, 360.0)
		ring_turns += model.ring_speed() * dt
		ui.set_ring(true, _to_screen(lure_pos), ring_from, ring_size, ring_angle, model.hits_left, model.hits_needed)
		if ring_turns > 2.2:
			_ring_judge(0)
	else:
		outcome = model.step(dt, _reeling())
		ring_timer -= dt
		if model.hits_left > 0 and ring_timer <= 0.0 and outcome == ReelModel.Result.PLAYING:
			_ring_start()
	lure_pos = Vector2(lure_pos.x, model.distance * PX)
	if model.bursting():
		_move_x(lure_pos.x + sin(clock * 7.0) * 60.0 * dt)
	lure_pos.y = minf(lure_pos.y, Seabed.floor_y(lure_pos.x) - 3.0)
	hooked.fight_pose(lure_pos, model.bursting(), dt)
	ui.set_fight(model.tension, model.stamina)
	ui.set_depth(model.distance)
	ui.set_place(Seabed.to_m(lure_pos.x), Game.floor_at(Seabed.to_m(lure_pos.x)))
	# 相手のようすを、上の窓に書く（少し時間がたってから）。
	fight_timer += dt
	if fight_timer > 1.2 and not ring_active:
		if model.tension > ReelModel.DANGER:
			ui.fight_note("danger")
		elif model.tension < ReelModel.SLACK * 1.5:
			ui.fight_note("slack_warn")
		elif model.bursting():
			ui.fight_note("rage")
		elif model.stamina < 0.3:
			ui.fight_note("tired")
	if model.bursting():
		shake = maxf(shake, 1.2 * hooked.data.get("pull", 0.5))
	if model.tension > ReelModel.DANGER:
		shake = maxf(shake, 1.0)
	match outcome:
		ReelModel.Result.CAUGHT:
			_caught()
		ReelModel.Result.BROKE, ReelModel.Result.LINE_OUT:
			ui.toast(Game.t("line_broke" if outcome == ReelModel.Result.BROKE else "line_out"))
			shake = 6.0
			_flash(Color("#ff4030"), 0.5)
			hooked.flee(lure_pos)
			hooked = null
			_back_to_surface()
		ReelModel.Result.ESCAPED:
			ui.toast(Game.t("escaped"))
			hooked.flee(lure_pos)
			hooked = null
			state = State.DIVE
			ui.mode("dive")


## 合わせの輪を出す：針は上から回りはじめ、当たり（バームクーヘン）は、そこから少し先のどこか。
func _ring_start() -> void:
	ring_active = true
	ring_turns = 0.0
	ring_size = model.ring_arc()
	ring_angle = random.randf_range(0.0, 360.0)
	ring_from = fposmod(ring_angle + random.randf_range(110.0, 250.0), 360.0)
	ui.set_ring(true, _to_screen(lure_pos), ring_from, ring_size, ring_angle, model.hits_left, model.hits_needed)
	ui.fight_note("strike_now")
	shake = maxf(shake, 2.0)
	_flash(Color("#fff2b0"), 0.25)


## 押したとき：針が当たりの中なら成功、真ん中ならパーフェクト。
func _ring_press() -> void:
	var off := absf(angle_difference(deg_to_rad(ring_angle), deg_to_rad(ring_from + ring_size / 2.0)))
	var half := deg_to_rad(ring_size / 2.0)
	_ring_judge(2 if off <= half * 0.3 else (1 if off <= half else 0))


func _ring_judge(quality: int) -> void:
	ring_active = false
	model.strike(quality)
	ui.set_ring(false)
	ui.ring_result(quality)
	ui.set_hits(model.hits_left, model.hits_needed)
	if quality > 0:
		_impact(3 if quality == 2 else 2, Color("#ffd84a") if quality == 2 else Color.WHITE)
		ui.burst("perfect" if quality == 2 else "good", ui.ring_center)
		_add_splash(lure_pos, 14)
	else:
		_impact(1, Color("#ff4030"))
	ring_timer = random.randf_range(1.6, 4.0)


## 釣り上げた：魚が水面から、回りながら飛び出す（大しぶき・紙吹雪・振動）。そのあと結果を出す。
func _caught() -> void:
	var entry := hooked.data
	var length := hooked.length_cm
	var first := Game.record_catch(entry.id, length)
	var price := 0 if entry.kind == "relic" else Game.sell_price(entry.id, length)
	land_result = [entry, length, first, price]
	state = State.LAND
	land_t = 0.0
	land_burst = false
	land_from = Vector2(lure_pos.x, 0)
	hooked.state = FishActor.State.HOOKED
	ui.mode("none")
	_add_splash(land_from, 40)
	for i in 3:
		ripples.append({"p": land_from, "t": -0.15 * i})
	_impact(3, Color.WHITE)
	ui.burst("catch", _to_screen(land_from))


func _land(dt: float) -> void:
	# 頂上のあたりは、ゆっくり（スローモーション）。
	var slow := 0.5 if land_t > 0.25 and land_t < 0.65 else 1.0
	land_t += dt * slow / 1.2
	var k := clampf(land_t, 0.0, 1.0)
	if is_instance_valid(hooked):
		var dir := hooked.dir if hooked.dir != 0.0 else 1.0
		hooked.position = land_from + Vector2(dir * 50.0 * k, -110.0 * sin(PI * k))
		hooked.rotation = -dir * k * TAU
		hooked.z_index = 8
	if land_t > 0.45 and not land_burst:
		land_burst = true
		ui.burst("get", _to_screen(land_from + Vector2(0, -110)))
		_impact(2, Color("#ffd84a"))
	if land_t >= 1.0:
		if is_instance_valid(hooked):
			hooked.queue_free()
			fishes.erase(hooked)
		hooked = null
		_add_splash(land_from + Vector2(50, 0), 20)
		state = State.RESULT
		_flash(Color.WHITE, 0.9)
		blur_all = 1.0
		ui.show_result(land_result[0], land_result[1], land_result[2], land_result[3])
		ui.burst("coins", Vector2(W / 2.0, 100))
		_rumble(2)


## 当たった手ごたえ：level 1（小）〜 3（大）。画面を揺らし、一瞬止め、光らせ、振動させる。
func _impact(level: int, color: Color) -> void:
	shake = maxf(shake, [0.0, 3.0, 6.0, 10.0][level])
	hitstop = maxf(hitstop, [0.0, 0.04, 0.07, 0.12][level])
	_flash(color, [0.0, 0.25, 0.4, 0.7][level])
	ui.shake_ui([0.0, 2.0, 4.0, 7.0][level])
	_rumble(level)


## 振動：ゲームパッドと、スマホ（ブラウザの端末の振動）。
func _rumble(level: int) -> void:
	var ms: int = [0, 60, 140, 320][level]
	Input.start_joy_vibration(0, 0.3 * level, 0.35 * level, ms / 1000.0)
	if OS.has_feature("web") or OS.has_feature("mobile"):
		Input.vibrate_handheld(ms)


## 砂ぼこり：底の色の、ふわっとした粒。dir があれば、うしろへ流れる。
func _kick_dust(count: int, power: float, dir := 0.0) -> void:
	var ground := Color(Game.area_at(Seabed.to_m(lure_pos.x)).ground).lightened(0.35)
	for i in count:
		var spread := random.randf_range(-1.0, 1.0)
		var v := Vector2(spread * 30.0 * power - dir * random.randf_range(10.0, 30.0), -random.randf_range(8.0, 28.0) * power)
		dust.append({"p": lure_pos + Vector2(random.randf_range(-3, 3), 2), "v": v, "t": 0.0, "life": random.randf_range(0.8, 1.6), "s": random.randf_range(2.0, 5.0) * (0.6 + power * 0.6), "c": ground})


# 見た目 -----------------------------------------------------------------------

func _update_world(dt: float) -> void:
	# カメラ：水の上では空も見え、潜るとルアーを画面の上の方に置いて下を見せる。
	var want_y := -60.0
	if state in [State.DIVE, State.HOOK, State.REEL]:
		want_y = maxf(-60.0, lure_pos.y + 45.0)
		# 海の底が近いときは、底を画面の下のほうに置く（地面で画面がうまらないように）。ルアーは画面に残す。
		var ground := Seabed.floor_y(camera.position.x)
		var lowest := lure_pos.y - (30.0 if state == State.REEL else H / 2.0 - 30.0)
		want_y = clampf(minf(want_y, ground - H / 2.0 + 40.0), lowest, lure_pos.y + 45.0)
	elif state in [State.CAST, State.LAND]:
		want_y = -60.0 if state == State.CAST else -40.0
	camera.position.y = lerpf(camera.position.y, want_y, minf(1.0, dt * 6.0))
	# 水の上では、船が画面の左寄り（x = 150）に来るように。
	var want_x := boat_x + W / 2.0 - BOAT_X
	if state in [State.DIVE, State.HOOK, State.REEL]:
		want_x = clampf(lure_pos.x, Seabed.to_px(float(spot.from)) + 60.0, Seabed.to_px(float(spot.to)) - 60.0)
	camera.position.x = want_x if state == State.SAIL else lerpf(camera.position.x, want_x, minf(1.0, dt * 5.0))
	boat.position.x = boat_x
	angler.position.x = boat_x + 2
	seabed.view = _view()
	var top_m := (camera.position.y - H / 2.0) / PX
	ocean.material.set_shader_parameter("top_m", top_m)
	ocean.material.set_shader_parameter("cam_x", camera.position.x - W / 2.0)
	# 場所の色合い（カメラのいる所。境目では、まざる）。
	var here := Game.area_at(Seabed.to_m(camera.position.x))
	area_tint = area_tint.lerp(Color(here.tint), minf(1.0, dt * 1.5))
	ocean.material.set_shader_parameter("area_tint", area_tint)
	ocean.material.set_shader_parameter("time_s", clock)
	var depth := maxf(0.0, lure_pos.y / PX)
	var darkness := 0.0
	if depth > 50.0:
		darkness = lerpf(0.0, 0.55, clampf((depth - 50.0) / 150.0, 0.0, 1.0))
	if depth > 200.0:
		darkness = lerpf(0.55, 0.9, clampf((depth - 200.0) / 800.0, 0.0, 1.0))
	if time_of_day == "night":
		darkness = maxf(darkness, 0.35 if depth > 1.0 else 0.0)
	dark.material.set_shader_parameter("darkness", darkness)
	darkness_now = darkness
	var lure_screen := lure_pos - camera.position + Vector2(W, H) / 2.0
	dark.material.set_shader_parameter("light_px", lure_screen)
	dark.material.set_shader_parameter("light_radius", 80.0 + darkness * 40.0)
	lure.position = lure_pos.round()
	# ルアーの光：暗いほど強く。
	glow.position = lure_pos
	glow.scale = Vector2.ONE * (0.9 + darkness * 1.4 + sin(clock * 3.0) * 0.05)
	if state in [State.SURFACE, State.SAIL, State.PANEL]:
		lure_pos = _rod_tip() + Vector2(6, 10)
	glow.modulate = Color(0.75, 0.95, 1.0, 0.18 + darkness * 0.55) if not state in [State.SURFACE, State.SAIL, State.PANEL, State.CHARGE] else Color(1, 1, 1, 0)
	# 揺れとひらめき。
	shake = maxf(0.0, shake - dt * 10.0)
	camera.offset = Vector2(random.randf_range(-1, 1), random.randf_range(-1, 1)) * shake
	flash = maxf(0.0, flash - dt * 2.5)
	# 仕上げ：ぼかさない帯は、潜っているときはルアー、水の上では船のあたり。
	var focus := clampf(lure_screen.y / H, 0.2, 0.8) if state in [State.DIVE, State.HOOK, State.REEL] else 0.68
	var pm: ShaderMaterial = post.material
	focus_y = lerpf(focus_y, focus, minf(1.0, dt * 4.0))
	blur_shown = move_toward(blur_shown, blur_all * 0.55, dt * 2.5)
	pm.set_shader_parameter("focus_y", focus_y)
	pm.set_shader_parameter("blur_all", blur_shown)
	pm.set_shader_parameter("flash", flash)
	pm.set_shader_parameter("flash_color", flash_color)
	pm.set_shader_parameter("bloom", (0.3 if camera.position.y < 40.0 else 0.6) + darkness * 0.6)
	pm.set_shader_parameter("vignette", 0.35 + darkness * 0.4)
	for b in bokeh.size():
		var k := bokeh[b]
		k.y -= dt * (3.0 + k.z * 0.3)
		k.x += sin(clock * 0.3 + k.z) * dt * 2.0
		if k.y < -k.z * 2.0:
			k.y += H * 3.0
		bokeh[b] = k
	bokeh_layer.queue_redraw()
	light_layer.queue_redraw()
	for b in bubbles.duplicate():
		b.t += dt
		b.p += Vector2(sin(b.t * 6.0 + b.s * 5.0) * 6.0, -14.0 * b.s) * dt
		if b.t > 2.2 or b.p.y < 0.0:
			bubbles.erase(b)
	for d in dust.duplicate():
		d.t += dt
		d.p += d.v * dt
		d.v *= pow(0.12, dt)
		d.v.y += 2.0 * dt
		if d.t > d.life:
			dust.erase(d)
	for r in ripples.duplicate():
		r.t += dt
		if r.t > 1.4:
			ripples.erase(r)
	# 空のもの：画面の外へ出たら、反対側から入れなおす（船が動いても空がとぎれない）。
	var left := camera.position.x - W / 2.0
	for gull in gulls:
		gull.position.x += 18.0 * dt
		gull.position.x = left - 20.0 + fposmod(gull.position.x - left + 20.0, W + 40.0)
	for cloud in clouds:
		cloud.position.x += 4.0 * dt
		cloud.position.x = left - 30.0 + fposmod(cloud.position.x - left + 30.0, W + 60.0)
	for jelly in jellies:
		jelly.update(dt)
	for s in splash.duplicate():
		s.t += dt
		s.p += s.v * dt
		s.v.y += 200.0 * dt
		if s.t > 0.8:
			splash.erase(s)
	lines.queue_redraw()


func _add_splash(at: Vector2, count := 10) -> void:
	for i in count:
		splash.append({"p": at, "v": Vector2(random.randf_range(-40, 40), random.randf_range(-90, -40)), "t": 0.0})


func _draw_lines() -> void:
	var top := camera.position.y - H / 2.0
	# 海の雪（ゆっくり沈む、小さな光の点）。深いほど見える。
	for s in snow:
		var y := fposmod(s.y + clock * (4.0 + s.z * 6.0), 2000.0) + floorf(top / 2000.0) * 2000.0
		if y < top:
			y += 2000.0
		if y > 2.0 and y < top + H:
			var alpha := clampf(y / (60.0 * PX), 0.15, 0.6) * (0.5 + s.z * 0.5)
			var left := camera.position.x - W / 2.0
			var sx := left + fposmod(s.x - left, W)
			lines.draw_rect(Rect2(Vector2(floorf(sx), floorf(y)), Vector2.ONE), Color(0.78, 0.94, 1.0, alpha))
	# 海面（ゆれる白い線）。
	if top < 4.0:
		var x0 := int(floorf((camera.position.x - W / 2.0) / 2.0) * 2.0)
		for x in range(x0, x0 + int(W) + 4, 2):
			var wave := roundf(sin(x * 0.08 + clock * 2.0) * 1.2)
			lines.draw_rect(Rect2(x, wave - 1, 2, 1), Color("#c8f0ff"))
			lines.draw_rect(Rect2(x, wave, 2, 1), Color("#8fd3f0"))
	# 竿と糸。
	var hand := angler.position + Vector2(7, 2)
	var tip := _rod_tip()
	if state == State.CHARGE:
		tip = hand + Vector2(-14, -16)
	elif state in [State.REEL]:
		tip = hand + Vector2(18, -6 + sin(clock * 20.0) * 2.0)
	_pixel_line(hand, tip, Color("#7a4a32"))
	if state != State.SURFACE or true:
		var slack := 0.0 if state == State.REEL else 10.0
		var mid := (tip + lure_pos) / 2.0 + Vector2(0, slack)
		var color := Color("#e0e8f0")
		if state == State.REEL and model and model.tension > ReelModel.DANGER:
			color = Color("#f07a44") if int(clock * 10.0) % 2 == 0 else Color("#d0443a")
		# 糸は長くなる（横にも数千 px）ので、ドットではなく細い線で描く。
		var pts := PackedVector2Array()
		for i in 17:
			var u := i / 16.0
			pts.append(tip.lerp(mid, u).lerp(mid.lerp(lure_pos, u), u))
		lines.draw_polyline(pts, Color(color, 0.8), 1.0, true)
	for s in splash:
		lines.draw_rect(Rect2(s.p.floor(), Vector2(2, 2)), Color(0.85, 0.95, 1.0, 1.0 - s.t / 0.8))
	for d in dust:
		var a: float = (1.0 - d.t / d.life) * 0.55
		var size: float = d.s * (1.0 + d.t * 1.5)
		lines.draw_circle(d.p, size, Color(d.c, a * 0.5))
		lines.draw_circle(d.p, size * 0.55, Color(d.c, a))
	for r in ripples:
		if r.t < 0.0:
			continue
		var k: float = r.t / 1.4
		var radius := 4.0 + k * 34.0
		lines.draw_set_transform(r.p, 0.0, Vector2(1.0, 0.22))
		lines.draw_arc(Vector2.ZERO, radius, 0, TAU, 40, Color(0.9, 0.98, 1.0, (1.0 - k) * 0.8), 2.0, true)
		lines.draw_arc(Vector2.ZERO, radius * 0.6, 0, TAU, 32, Color(0.9, 0.98, 1.0, (1.0 - k) * 0.5), 1.0, true)
		lines.draw_set_transform(Vector2.ZERO)
	for b in bubbles:
		var a := clampf(1.0 - b.t / 2.2, 0.0, 1.0)
		lines.draw_arc(b.p, 1.2 * b.s, 0, TAU, 10, Color(0.85, 0.97, 1.0, 0.7 * a), 0.6, true)
		lines.draw_rect(Rect2(b.p + Vector2(-0.5, -0.8) * b.s, Vector2(0.6, 0.6)), Color(1, 1, 1, 0.8 * a))
	# 投げる先の目じるし（力をためているあいだ）。
	if state == State.CHARGE:
		var x := lerpf(boat_x + 70, boat_x + W - 180, power)
		lines.draw_set_transform(Vector2(x, 0), 0.0, Vector2(1.0, 0.3))
		var pulse := 6.0 + sin(clock * 10.0) * 1.0
		lines.draw_arc(Vector2.ZERO, pulse, 0, TAU, 24, Color("#ffd84a"), 1.5, true)
		lines.draw_arc(Vector2.ZERO, pulse + 4.0, 0, TAU, 24, Color(1.0, 0.85, 0.3, 0.4), 1.0, true)
		lines.draw_set_transform(Vector2.ZERO)
		lines.draw_line(Vector2(x, -10), Vector2(x, -3), Color(1.0, 0.85, 0.3, 0.8), 1.0, true)
	# 合わせる時間の輪（ちぢんでいき、なくなる前に押す）。
	if state == State.HOOK:
		var k := clampf(hook_timer / HOOK_WINDOW, 0.0, 1.0)
		lines.draw_arc(lure_pos, 6.0 + 22.0 * k, 0, TAU, 40, Color(1.0, 0.85, 0.3, 0.9), 2.0, true)
		lines.draw_arc(lure_pos, 6.0, 0, TAU, 24, Color(1, 1, 1, 0.9), 1.0, true)
		# 魚の上に「！」。
		if hooked:
			var mark := hooked.position + Vector2(0, -hooked.sprite.sprite_frames.get_frame_texture("swim", 0).get_height() * 0.5 - 10)
			var f := Widgets.font()
			lines.draw_string_outline(f, mark + Vector2(-4, 0), "!", HORIZONTAL_ALIGNMENT_LEFT, -1, 16, 4, Color("#060a1c"))
			lines.draw_string(f, mark + Vector2(-4, 0), "!", HORIZONTAL_ALIGNMENT_LEFT, -1, 16, Color("#ffd84a"))


## 世界の位置を、画面の位置に。
func _to_screen(at: Vector2) -> Vector2:
	return at - camera.position + Vector2(W, H) / 2.0


func _flash(color: Color, amount: float) -> void:
	flash_color = color
	flash = maxf(flash, amount)


## 暗い海でも光るもの。暗いほど強く見える。
func _draw_lights() -> void:
	var view := _view().grow(40)
	var strength := clampf(darkness_now * 1.3, 0.0, 1.0)
	if strength <= 0.02:
		return
	for l in seabed.lights:
		if view.has_point(l.p):
			var r: float = l.r * (1.0 + 0.08 * sin(clock * 3.0 + l.p.x))
			light_layer.draw_texture_rect(soft, Rect2(_to_screen(l.p) - Vector2.ONE * r, Vector2.ONE * r * 2.0), false, Color(l.color, 0.55 * strength))
	# 光る生きもの（チョウチンアンコウ・ハダカイワシ・デメニギス・メガマウス）。
	for f in fishes:
		if is_instance_valid(f) and f.data.id in ["anglerfish", "lanternfish", "barreleye", "megamouth", "ancient-gear", "metal"] and view.has_point(f.position):
			var r2 := 14.0 if f.data.size != "huge" else 40.0
			light_layer.draw_texture_rect(soft, Rect2(_to_screen(f.position) - Vector2.ONE * r2, Vector2.ONE * r2 * 2.0), false, Color(0.4, 0.9, 1.0, 0.5 * strength))


## 手前のぼけた光の玉：カメラより速く動く（手前にあるように見える）。浅いところほど多い。
func _draw_bokeh() -> void:
	var under := camera.position.y > 40.0
	if not under:
		return
	var top := camera.position.y
	var amount := clampf(1.0 - top / (220.0 * PX), 0.25, 1.0)
	for k in bokeh:
		var y := fposmod(k.y - top * 1.6, H * 3.0) - H
		if y < -k.z or y > H + k.z:
			continue
		var color := Color(0.6, 0.9, 1.0, k.w * amount)
		bokeh_layer.draw_texture_rect(soft, Rect2(Vector2(k.x, y) - Vector2.ONE * k.z, Vector2.ONE * k.z * 2.0), false, color)


## ピクセルの線（ぼかさない）。
func _pixel_line(a: Vector2, b: Vector2, color: Color) -> void:
	var steps := int(maxf(absf(b.x - a.x), absf(b.y - a.y)))
	for i in steps + 1:
		var p := a.lerp(b, float(i) / maxf(1.0, float(steps)))
		lines.draw_rect(Rect2(p.floor(), Vector2.ONE), color)
