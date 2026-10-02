extends Node2D
## ディープラインの1回の釣り：水の上で投げる → 潜る → 掛ける → 引き上げる → 結果。
## 海面が y = 0、下が深い。1 m = 8 px。画面は 480×270。
##
## 開発用（コマンドラインの -- のあと）：
##   --state=dive|reel|result|shop|dex  --depth=60  --fish=tuna  --time=night  --seed=1
##   --shot=out.png（少し待って画面を保存して終わる）  --fresh（記録を消して始める）

enum State { SURFACE, CHARGE, CAST, DIVE, HOOK, REEL, RESULT, PANEL }

const PX := 8.0
const W := 480.0
const H := 270.0
const SINK := 6.0
const RISE := 12.0
const STEER := 110.0
const HOOK_WINDOW := 0.6
const BOAT_X := 150.0
const ROD_TIP := Vector2(BOAT_X + 22, -34)

var state := State.SURFACE
var random := RandomNumberGenerator.new()
var time_of_day := "day"

var ui: GameUI
var camera: Camera2D
var ocean: ColorRect
var dark: ColorRect
var world: Node2D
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

var lure_pos := Vector2(BOAT_X, -30)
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
	_make_surface()
	_make_walls()

	lines = Node2D.new()
	lines.z_index = 5
	lines.draw.connect(_draw_lines)
	world.add_child(lines)
	lure = AnimatedSprite2D.new()
	lure.sprite_frames = Sheet.frames("lure")
	lure.play("shine")
	lure.z_index = 6
	world.add_child(lure)

	var front := CanvasLayer.new()
	front.layer = 5
	add_child(front)
	dark = ColorRect.new()
	dark.size = Vector2(W, H)
	dark.mouse_filter = Control.MOUSE_FILTER_IGNORE
	dark.material = ShaderMaterial.new()
	dark.material.shader = load("res://scripts/dark.gdshader")
	front.add_child(dark)

	ui = GameUI.new()
	add_child(ui)
	ui.cast_pressed.connect(_charge)
	ui.cast_released.connect(_release)
	ui.shop_opened.connect(func(): _open_panel("shop"))
	ui.dex_opened.connect(func(): _open_panel("dex"))
	ui.reel_button.connect(func(down): reel_held = down)
	ui.surface_pressed.connect(_back_to_surface)
	ui.result_closed.connect(_back_to_surface)
	ui.panel_closed.connect(func(): _to_surface_idle())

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
	var depth := float(args.get("depth", "30"))
	match args.get("state", ""):
		"dive":
			_start_dive(Vector2(W / 2, depth * PX))
		"reel":
			var entry: Dictionary = Game.fish_by_id.get(args.get("fish", "mackerel"), Game.fish[0])
			_start_dive(Vector2(W / 2, depth * PX))
			var actor := _spawn_fish(entry, lure_pos)
			_on_bite(actor)
			_start_reel()
		"result":
			var entry: Dictionary = Game.fish_by_id.get(args.get("fish", "sea-bream"), Game.fish[0])
			state = State.RESULT
			ui.mode("none")
			var length := Spawner.length_of(entry, random)
			ui.show_result(entry, length, true, Game.sell_price(entry.id, length))
		"shop":
			_open_panel("shop")
		"dex":
			_open_panel("dex")


# 水の上 -----------------------------------------------------------------------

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
	boat.position = Vector2(BOAT_X, -6)
	boat.z_index = 2
	world.add_child(boat)
	angler = AnimatedSprite2D.new()
	angler.sprite_frames = Sheet.frames("angler")
	angler.play("idle")
	angler.position = Vector2(BOAT_X + 2, -26)
	angler.z_index = 3
	world.add_child(angler)


## 浅いところの壁：岩と海藻（左右のふち）。
func _make_walls() -> void:
	var y := 40.0
	while y < 70.0 * PX:
		for side in [0, 1]:
			if random.randf() < 0.55:
				var rock := Sprite2D.new()
				rock.texture = Sheet.still("rock")
				rock.position = Vector2(-6.0 if side == 0 else W + 6.0, y + random.randf_range(-6, 6))
				rock.rotation = PI / 2 if side == 0 else -PI / 2
				rock.z_index = -1
				world.add_child(rock)
				if y < 40.0 * PX and random.randf() < 0.7:
					var weed := AnimatedSprite2D.new()
					weed.sprite_frames = Sheet.frames("seaweed")
					weed.play("sway")
					weed.frame = random.randi() % 4
					weed.position = Vector2(14.0 if side == 0 else W - 14.0, y - 18)
					weed.z_index = -1
					world.add_child(weed)
		y += random.randf_range(36, 70)


func _to_surface_idle() -> void:
	state = State.SURFACE
	lure_pos = ROD_TIP + Vector2(6, 10)
	angler.play("idle")
	ui.mode("surface")
	ui.set_power(-1.0)


func _charge() -> void:
	if state != State.SURFACE:
		return
	state = State.CHARGE
	power = 0.0
	power_dir = 1.0
	angler.play("charge")


func _release() -> void:
	if state != State.CHARGE:
		return
	state = State.CAST
	angler.play("cast")
	ui.set_power(-1.0)
	cast_from = ROD_TIP
	cast_to = Vector2(lerpf(BOAT_X + 70, W - 30, power), 0)
	cast_t = 0.0


func _start_dive(at: Vector2) -> void:
	state = State.DIVE
	lure_pos = at
	steer_target = -1.0
	limit_told = false
	_clear_sea()
	_make_jellies()
	angler.play("reel")
	ui.mode("dive")
	_add_splash(Vector2(at.x, 0))


func _clear_sea() -> void:
	for f in fishes:
		if is_instance_valid(f):
			f.queue_free()
	fishes.clear()
	for j in jellies:
		j.queue_free()
	jellies.clear()


func _make_jellies() -> void:
	var y := 12.0 * PX
	var bottom := Game.stat("reel") * PX
	while y < bottom:
		if random.randf() < 0.45:
			var jelly := Jelly.new()
			jelly.position = Vector2(random.randf_range(40, W - 40), y)
			jelly.setup(random)
			world.add_child(jelly)
			jellies.append(jelly)
		y += random.randf_range(18, 34) * PX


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
	if name == "shop":
		ui.show_shop()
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
			if pressed and at.y < H - 40:
				_charge()
		State.CHARGE:
			if not pressed:
				_release()
		State.DIVE:
			steer_target = at.x if pressed else -1.0
		State.HOOK:
			if pressed:
				_start_reel()


func _on_action(pressed: bool) -> void:
	match state:
		State.SURFACE:
			if pressed:
				_charge()
		State.CHARGE:
			if not pressed:
				_release()
		State.HOOK:
			if pressed:
				_start_reel()


func _reeling() -> bool:
	return Input.is_action_pressed("action") or pointer_down or reel_held


# 毎フレーム -------------------------------------------------------------------

func _process(dt: float) -> void:
	clock += dt
	match state:
		State.CHARGE:
			power += power_dir * dt * 1.1
			if power >= 1.0 or power <= 0.0:
				power_dir = -power_dir
				power = clampf(power, 0.0, 1.0)
			ui.set_power(power)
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
	_update_world(dt)
	if _shot != "":
		_shot_timer -= dt
		if _shot_timer <= 0.0:
			get_viewport().get_texture().get_image().save_png(_shot)
			get_tree().quit()


func _dive(dt: float) -> void:
	var max_y := Game.stat("reel") * PX
	if stun > 0.0:
		stun -= dt
		lure_pos.y -= 40.0 * dt
	else:
		var steer := Input.get_axis("steer_left", "steer_right")
		if steer != 0.0:
			lure_pos.x += steer * STEER * dt
		elif steer_target >= 0.0:
			lure_pos.x = move_toward(lure_pos.x, steer_target, STEER * dt)
		if Input.is_action_pressed("reel_up") or reel_held:
			lure_pos.y -= RISE * PX * dt
		else:
			lure_pos.y = minf(max_y, lure_pos.y + SINK * PX * dt)
	lure_pos.x = clampf(lure_pos.x, 14.0, W - 14.0)
	if lure_pos.y >= max_y - 0.5 and not limit_told:
		limit_told = true
		ui.toast(Game.t("depth_limit"))
	if lure_pos.y <= 0.0:
		_back_to_surface()
		return
	var depth := lure_pos.y / PX
	Game.reach(depth)
	ui.set_depth(depth)
	if depth > 150.0 and not signal_told:
		signal_told = true
		ui.toast(Game.t("signal"), 4.0)
	for jelly in jellies:
		if stun <= 0.0 and jelly.touches(lure_pos):
			stun = 0.5
			ui.toast(Game.t("shock"), 1.2)
			for f in fishes:
				if is_instance_valid(f) and f.position.distance_to(lure_pos) < 60.0:
					f.flee(lure_pos)
	_spawn(dt)
	var bounds := Rect2(0, camera.position.y - H, W, H * 2)
	for f in fishes.duplicate():
		if not is_instance_valid(f):
			fishes.erase(f)
			continue
		f.update(dt, lure_pos, stun <= 0.0, bounds)
		if f.position.y < camera.position.y - H * 1.5 or f.position.y > camera.position.y + H * 2.5:
			fishes.erase(f)
			f.queue_free()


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
	var y := lure_pos.y + random.randf_range(-H * 0.4, H * 0.9)
	var depth := y / PX
	if depth < 1.5:
		return
	var entry := Spawner.pick(Game.fish, depth, time_of_day, random)
	if entry.is_empty():
		return
	var x := -24.0 if random.randf() < 0.5 else W + 24.0
	if entry.kind == "relic":
		x = random.randf_range(60, W - 60)
		y = lure_pos.y + H * 0.8
	_spawn_fish(entry, Vector2(x, y))


func _spawn_fish(entry: Dictionary, at: Vector2) -> FishActor:
	var actor := FishActor.new()
	actor.position = at
	actor.setup(entry, Spawner.length_of(entry, random), random)
	if at.x < 0:
		actor.dir = 1.0
	elif at.x > W:
		actor.dir = -1.0
	actor._face()
	actor.bit.connect(_on_bite)
	actor.z_index = 4 if entry.size == "large" else 4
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
	# 糸は、とどく深さより少しだけ長く出せる（魚に引き出されるぶん）。
	var reel_max := maxf(Game.stat("reel"), lure_pos.y / PX) + 30.0
	var gear := {"reel": reel_max, "rod": Game.stat("rod"), "line": Game.stat("line")}
	model = ReelModel.new(hooked.data, lure_pos.y / PX, gear, random)
	ui.mode("reel")


func _reel(dt: float) -> void:
	var outcome := model.step(dt, _reeling())
	lure_pos = Vector2(lure_pos.x, model.distance * PX)
	if model.bursting():
		lure_pos.x = clampf(lure_pos.x + sin(clock * 7.0) * 60.0 * dt, 20.0, W - 20.0)
	hooked.fight_pose(lure_pos, model.bursting(), dt)
	ui.set_fight(model.tension, model.stamina)
	ui.set_depth(model.distance)
	match outcome:
		ReelModel.Result.CAUGHT:
			_caught()
		ReelModel.Result.BROKE, ReelModel.Result.LINE_OUT:
			ui.toast(Game.t("line_broke" if outcome == ReelModel.Result.BROKE else "line_out"))
			hooked.flee(lure_pos)
			hooked = null
			_back_to_surface()
		ReelModel.Result.ESCAPED:
			ui.toast(Game.t("escaped"))
			hooked.flee(lure_pos)
			hooked = null
			state = State.DIVE
			ui.mode("dive")


func _caught() -> void:
	var entry := hooked.data
	var length := hooked.length_cm
	var first := Game.record_catch(entry.id, length)
	var price := 0 if entry.kind == "relic" else Game.sell_price(entry.id, length)
	hooked.queue_free()
	fishes.erase(hooked)
	hooked = null
	_add_splash(Vector2(lure_pos.x, 0))
	state = State.RESULT
	ui.mode("none")
	ui.show_result(entry, length, first, price)


# 見た目 -----------------------------------------------------------------------

func _update_world(dt: float) -> void:
	# カメラ：水の上では空も見え、潜るとルアーを画面の上の方に置いて下を見せる。
	var want_y := -60.0
	if state in [State.DIVE, State.HOOK, State.REEL]:
		want_y = maxf(-60.0, lure_pos.y + 45.0)
	elif state == State.CAST:
		want_y = -60.0
	camera.position.y = lerpf(camera.position.y, want_y, minf(1.0, dt * 6.0))
	var top_m := (camera.position.y - H / 2.0) / PX
	ocean.material.set_shader_parameter("top_m", top_m)
	ocean.material.set_shader_parameter("time_s", clock)
	var depth := maxf(0.0, lure_pos.y / PX)
	var darkness := 0.0
	if depth > 50.0:
		darkness = lerpf(0.0, 0.55, clampf((depth - 50.0) / 150.0, 0.0, 1.0))
	if time_of_day == "night":
		darkness = maxf(darkness, 0.35 if depth > 1.0 else 0.0)
	dark.material.set_shader_parameter("darkness", darkness)
	var lure_screen := lure_pos - camera.position + Vector2(W, H) / 2.0
	dark.material.set_shader_parameter("light_px", lure_screen)
	dark.material.set_shader_parameter("light_radius", 80.0)
	lure.position = lure_pos.round()
	lure.visible = state != State.SURFACE or true
	for gull in gulls:
		gull.position.x += 18.0 * dt
		if gull.position.x > W + 20:
			gull.position.x = -20
	for cloud in clouds:
		cloud.position.x += 4.0 * dt
		if cloud.position.x > W + 30:
			cloud.position.x = -30
	for jelly in jellies:
		jelly.update(dt)
	for s in splash.duplicate():
		s.t += dt
		s.p += s.v * dt
		s.v.y += 200.0 * dt
		if s.t > 0.8:
			splash.erase(s)
	lines.queue_redraw()


func _add_splash(at: Vector2) -> void:
	for i in 10:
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
			lines.draw_rect(Rect2(Vector2(floorf(s.x), floorf(y)), Vector2.ONE), Color(0.78, 0.94, 1.0, alpha))
	# 海面（ゆれる白い線）。
	if top < 4.0:
		for x in range(0, int(W), 2):
			var wave := roundf(sin(x * 0.08 + clock * 2.0) * 1.2)
			lines.draw_rect(Rect2(x, wave - 1, 2, 1), Color("#c8f0ff"))
			lines.draw_rect(Rect2(x, wave, 2, 1), Color("#8fd3f0"))
	# 竿と糸。
	var hand := angler.position + Vector2(7, 2)
	var tip := ROD_TIP
	if state == State.CHARGE:
		tip = hand + Vector2(-14, -16)
	elif state in [State.REEL]:
		tip = hand + Vector2(18, -6 + sin(clock * 20.0) * 2.0)
	_pixel_line(hand, tip, Color("#7a4a32"))
	if state != State.SURFACE or true:
		var slack := 0.0 if state == State.REEL else 10.0
		var mid := (tip + lure_pos) / 2.0 + Vector2(0, slack)
		var prev := tip
		for i in range(1, 17):
			var u := i / 16.0
			var p := tip.lerp(mid, u).lerp(mid.lerp(lure_pos, u), u)
			var color := Color("#e0e8f0")
			if state == State.REEL and model and model.tension > ReelModel.DANGER:
				color = Color("#f07a44") if int(clock * 10.0) % 2 == 0 else Color("#d0443a")
			_pixel_line(prev, p, Color(color, 0.8))
			prev = p
	for s in splash:
		lines.draw_rect(Rect2(s.p.floor(), Vector2(2, 2)), Color(0.85, 0.95, 1.0, 1.0 - s.t / 0.8))


## ピクセルの線（ぼかさない）。
func _pixel_line(a: Vector2, b: Vector2, color: Color) -> void:
	var steps := int(maxf(absf(b.x - a.x), absf(b.y - a.y)))
	for i in steps + 1:
		var p := a.lerp(b, float(i) / maxf(1.0, float(steps)))
		lines.draw_rect(Rect2(p.floor(), Vector2.ONE), color)
