extends Node2D
## 潜水艇モード（2人で遊ぶ、rnakaa/family-tree#61）の画面。
## 動きと当たりはひろばのサーバーが決め（packages/plaza の games/subdive.ts）、ここは届いた状態を描く。
## 自分の潜水艇だけは手元でも動かし（予測）、サーバーの位置へなめらかに寄せる。ほかのものは、
## 届いた位置と速さから少し先まで進めて、なめらかに見せる。
## カメラは2人のまん中を追う（2人はサーバーが画面の外まで離れさせない）。
## 中層から下には岩（sub_rocks.gd）があり、洞窟に入るとかべが透ける。酸素がなくなると緊急浮上。
## 潜水艇の強化（釣りのお店で買う）は、段階だけをサーバーへ送る（値はサーバーが決める）。
##
## 開発用：godot --path games/deep-line -- --mode=subdive --replay=記録.json [--self=id] [--shot=out.png --shot-time=3]

const PX := 8.0
const W := 480.0
const H := 270.0
## サーバーと同じ決めごと（games/subdive.ts）。
const WORLD_W := 90.0
const FLOOR := 800.0
const SUB_SPEED := 8.0
const SUB_RADIUS := 1.1
const NET_RADIUS := 2.4
const LOADOUT_DEPTH := 5.0
## 強化の段階を送る順（サーバーの SUB_UPGRADE_KINDS と同じ）。
const SUB_KINDS := ["hull", "armor", "tank", "engine", "net"]
## 鉱石の光の色。
const ORE_GLOW := {"ore-copper": Color(1.0, 0.55, 0.3), "ore-silver": Color(0.55, 0.7, 1.0), "ore-gold": Color(1.0, 0.85, 0.3), "ore-crystal": Color(0.5, 0.9, 1.0)}
const SHOCK_RADIUS := 4.0
const SPREAD_X := 54.0
const SPREAD_Y := 27.75

var link: SubLink
var ui: GameUI
var hud: SubHud
var camera: Camera2D
var ocean: ColorRect
var dark: ColorRect
var post: ColorRect
var world: Node2D
var lines: Node2D
var light_layer: Node2D
var rocks: SubRocks
var soft: Texture2D

var self_id := ""
var players: Array = []
var latest: Dictionary = {}
var state_age := 0.0
var last_seq := 0
var subs := {}
var fish := {}
var hazards := {}
var items := {}
## 網の演出（番号 → 投げた人・いまの位置・場面 fly/open/back・とった魚…）。サーバーの網が消えたあとも、
## 船へ巻きもどすところまで、ここで見せる。
var net_fx := {}
## 網を撃つ筒の向き（潜水艇ごと）と、撃った反動の残り時間。
var aims := {}
var recoil := {}
## 撃った瞬間の光の輪（筒の口）。
var puffs: Array[Dictionary] = []
var bubbles: Array[Dictionary] = []
var bolts: Array[Dictionary] = []

## 自分の潜水艇（手元で予測した位置と速さ、m）。
var own := Vector2.ZERO
var own_v := Vector2.ZERO
var own_ready := false
var input := Vector2.ZERO
var sent_input := Vector2(99, 99)
var send_timer := 0.0
var pointer_down := false
var pointer_at := Vector2.ZERO
var pointer_time := 0.0
var pointer_moved := 0.0
var clock := 0.0
var shake := 0.0
var flash := 0.0
var flash_color := Color.WHITE
var over_shown := false
var darkness_now := 0.0
## 強化の段階を送ってからの待ち時間（サーバーの段階と合うまで、ときどき送りなおす）。
var loadout_timer := 0.0
var replay := false
## 洞窟の中の暗さ（0〜1、なめらかに変える）。
var cave_dim := 0.0
var _shot := ""
var _shot_timer := 0.0


func _ready() -> void:
	# ひろばの部屋の中（iframe）では、枠の大きさが 480×270 の整数倍とはかぎらない。小さく描かれないよう、
	# この画面だけは、枠いっぱいまで（整数倍でなくても）広げる。
	get_tree().root.content_scale_stretch = Window.CONTENT_SCALE_STRETCH_FRACTIONAL
	var args := _args()
	_shot = args.get("shot", "")
	_shot_timer = float(args.get("shot-time", "3.0"))
	soft = _soft_texture()

	var back := CanvasLayer.new()
	back.layer = -10
	add_child(back)
	ocean = _rect("res://scripts/ocean.gdshader")
	back.add_child(ocean)
	var sky: ShaderMaterial = ocean.material
	sky.set_shader_parameter("sky_top", Color("#3b82c4"))
	sky.set_shader_parameter("sky_bottom", Color("#c8f0ff"))
	sky.set_shader_parameter("sun", Vector2(380, -17))
	sky.set_shader_parameter("sun_color", Color("#fff6d8"))
	sky.set_shader_parameter("island", Color("#5f8fb8"))

	world = Node2D.new()
	add_child(world)
	camera = Camera2D.new()
	camera.position = Vector2(WORLD_W * PX / 2.0, 40)
	world.add_child(camera)
	# 海の上の母船。
	var boat := AnimatedSprite2D.new()
	boat.sprite_frames = Sheet.frames("boat")
	boat.play("bob")
	boat.position = Vector2(WORLD_W * PX / 2.0, -6)
	world.add_child(boat)
	lines = Node2D.new()
	lines.z_index = 6
	lines.draw.connect(_draw_world)
	world.add_child(lines)
	rocks = SubRocks.new()
	rocks.camera = camera
	world.add_child(rocks)

	var front := CanvasLayer.new()
	front.layer = 5
	add_child(front)
	dark = _rect("res://scripts/dark.gdshader")
	front.add_child(dark)
	var lights := CanvasLayer.new()
	lights.layer = 6
	add_child(lights)
	light_layer = Node2D.new()
	var add := CanvasItemMaterial.new()
	add.blend_mode = CanvasItemMaterial.BLEND_MODE_ADD
	light_layer.material = add
	light_layer.draw.connect(_draw_lights)
	lights.add_child(light_layer)
	var post_layer := CanvasLayer.new()
	post_layer.layer = 8
	add_child(post_layer)
	post = _rect("res://scripts/fx/post.gdshader")
	post_layer.add_child(post)

	# 演出（火花・大きな字・揺れ）は、1人用の画面の部品を借りる。
	ui = GameUI.new()
	add_child(ui)
	ui.mode("none")
	hud = SubHud.new()
	add_child(hud)

	link = SubLink.new()
	add_child(link)
	link.joined.connect(_on_joined)
	link.state.connect(_on_state)
	if args.has("replay"):
		# 記録を見るだけのときは、コインなどの記録を書かない。
		replay = true
		Game.no_save = true
		link.play_replay(args.replay, args.get("self", ""))


func _args() -> Dictionary:
	var result := {}
	for arg in OS.get_cmdline_user_args():
		if arg.begins_with("--"):
			var parts := arg.substr(2).split("=", true, 1)
			result[parts[0]] = parts[1] if parts.size() > 1 else "1"
	return result


func _rect(shader: String) -> ColorRect:
	var rect := ColorRect.new()
	rect.size = Vector2(W, H)
	rect.mouse_filter = Control.MOUSE_FILTER_IGNORE
	rect.material = ShaderMaterial.new()
	rect.material.shader = load(shader)
	return rect


func _soft_texture() -> Texture2D:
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


# 届いたもの -------------------------------------------------------------------

func _on_joined(id: String, list: Array) -> void:
	self_id = id
	players = list
	hud.setup(self_id, players)


func _on_state(data: Dictionary) -> void:
	latest = data
	state_age = 0.0
	_sync_subs(data.subs)
	_sync_list(fish, data.fish, "fish")
	_sync_list(hazards, data.hazards, "hazard")
	_sync_list(items, data.items, "item")
	_sync_nets(data.nets)
	rocks.sync(data.get("rocks", []))
	for event in data.events:
		if int(event.seq) > last_seq:
			last_seq = int(event.seq)
			_on_event(event)
	hud.update_state(data)
	if data.status == "over" and not over_shown:
		over_shown = true
		_finish(data)


func _sync_subs(list: Array) -> void:
	for i in list.size():
		var s: Dictionary = list[i]
		var id: String = s.id
		if not subs.has(id):
			var node := AnimatedSprite2D.new()
			node.sprite_frames = Sheet.frames("sub-a" if i == 0 else "sub-b")
			node.play("run")
			node.z_index = 5
			world.add_child(node)
			subs[id] = {"node": node, "pos": Vector2(s.x, s.y), "color": Color("#ffd84a") if i == 0 else Color("#4fc8d8")}
			if id == self_id:
				own = Vector2(s.x, s.y)
				own_ready = true
		var entry: Dictionary = subs[id]
		entry.target = Vector2(s.x, s.y)
		entry.vel = Vector2(s.vx, s.vy)
		entry.face = int(s.face)
		entry.hull = int(s.hull)
		entry.hull_max = maxf(1.0, float(s.get("hullMax", 100)))
		entry.inv = bool(s.inv)
		entry.speed = float(s.get("speed", SUB_SPEED))
		entry.emergency = bool(s.get("emergency", false))
		if id == self_id:
			_check_loadout(s)


## 自分の強化の段階（釣りのお店で買ったもの）を、サーバーの段階と合うまで送る（まだ潜っていないときだけ）。
func _check_loadout(s: Dictionary) -> void:
	if replay or float(s.get("deepest", 0)) >= LOADOUT_DEPTH or loadout_timer > 0.0:
		return
	var want := []
	for kind in SUB_KINDS:
		want.append(int(Game.levels.get("sub_" + kind, 0)))
	var have: Array = s.get("lv", [])
	var same := have.size() == want.size()
	for i in mini(have.size(), want.size()):
		if int(have[i]) != int(want[i]):
			same = false
	if same:
		return
	loadout_timer = 1.0
	var action := {"type": "loadout"}
	for i in SUB_KINDS.size():
		action[SUB_KINDS[i]] = want[i]
	link.act(action)


## 魚・じゃまもの・ひろうもの：番号で、ふえたら作り、なくなったら消す。
func _sync_list(table: Dictionary, list: Array, kind: String) -> void:
	var seen := {}
	for row in list:
		var n: int = int(row[0])
		seen[n] = true
		if not table.has(n):
			var node := AnimatedSprite2D.new()
			var name: String = row[1]
			match kind:
				"hazard":
					name = {"jelly": "jellyfish", "shock": "shock-jelly", "shark": "shark"}[row[1]]
			node.sprite_frames = Sheet.frames(name)
			var anim := "swim" if node.sprite_frames.has_animation("swim") else String(node.sprite_frames.get_animation_names()[0])
			node.play(anim)
			node.z_index = 3
			node.position = Vector2(row[2], row[3]) * PX
			world.add_child(node)
			table[n] = {"node": node, "kind": row[1]}
		var entry: Dictionary = table[n]
		entry.target = Vector2(row[2], row[3]) * PX
		if kind != "item":
			entry.dir = int(row[4])
			entry.extra = row[5]
	for n in table.keys():
		if not seen.has(n):
			table[n].node.queue_free()
			table.erase(n)


func _on_event(event: Dictionary) -> void:
	var at := _to_screen(Vector2(event.get("x", 0.0), event.get("y", 0.0)) * PX)
	match event.k:
		"catch":
			_net_catch(event)
			var big: bool = event.points >= 400
			ui.burst("get" if big else "good", at)
			ui.popup("+%d" % int(event.points), at + Vector2(0, -18), Widgets.GOLD, 32 if big else 24)
			_impact(3 if big else 1, Color("#ffd84a") if big else Color.WHITE, self_id in event.by)
		"struggle":
			var text := Game.t("net_both") if event.got >= event.need else Game.t("net_more", {"n": int(event.need) - int(event.got)})
			ui.popup(text, at + Vector2(0, -20), Widgets.TEXT, 20)
			ui.burst("bite", at)
			_impact(1, Color.WHITE, false)
		"hit":
			var mine: bool = event.who == self_id
			ui.burst("bite", at)
			ui.popup("-%d" % int(event.damage), at + Vector2(0, -14), Widgets.RED, 24)
			_impact(3 if mine else 1, Color("#ff4030"), mine)
			for i in 12:
				bubbles.append({"p": Vector2(event.x, event.y) * PX, "v": Vector2(randf_range(-40, 40), randf_range(-60, -10)), "t": 0.0})
		"net":
			pass
		"repair":
			ui.burst("good", at)
			ui.popup(Game.t("sub_repair"), at + Vector2(0, -16), Widgets.GREEN, 20)
		"emergency":
			var mine: bool = event.who == self_id
			_impact(3 if mine else 1, Color("#ff4030"), mine)
			hud.emergency(String(event.who), mine)
			for i in 20:
				bubbles.append({"p": Vector2(event.x, event.y) * PX + Vector2(randf_range(-8, 8), 0), "v": Vector2(randf_range(-30, 30), randf_range(-90, -30)), "t": 0.0})
		"treasure":
			ui.burst("get", at)
			ui.burst("coins", at)
			ui.popup("+%d" % int(event.points), at + Vector2(0, -24), Widgets.GOLD, 40)
			_impact(3, Color("#ffd84a"), true)


# 網 ---------------------------------------------------------------------------

## 網を撃つ筒の口（世界の px）：潜水艇の上の前。
func _mouth(id: String) -> Vector2:
	if not subs.has(id):
		return Vector2.ZERO
	var entry: Dictionary = subs[id]
	return entry.pos * PX + Vector2(float(entry.get("face", 1)) * 9.0, -7.0)


func _sync_nets(list: Array) -> void:
	var seen := {}
	for row in list:
		var n: int = int(row[0])
		var owner: String = row[1]
		var target := Vector2(row[2], row[3]) * PX
		seen[n] = true
		if not net_fx.has(n):
			# 新しい網：筒の口から撃ち出す（反動・泡・筒がその向きを向く）。
			# 網はいつも潜水艇の向いている方へ飛ぶ。
			var mouth := _mouth(owner)
			var aim := Vector2(signf(target.x - mouth.x) if absf(target.x - mouth.x) > 0.5 else float(_face(owner)), 0)
			net_fx[n] = {"owner": owner, "pos": mouth, "target": target, "phase": "fly", "t": 0.0, "aim": aim, "spin": randf() * TAU, "catches": [], "radius": float(row[5]) if row.size() > 5 else NET_RADIUS}
			aims[owner] = aim
			recoil[owner] = 0.18
			puffs.append({"p": mouth, "aim": aim, "t": 0.0})
			for i in 8:
				bubbles.append({"p": mouth + aim * 4.0, "v": aim.rotated(randf_range(-0.6, 0.6)) * randf_range(20, 60) + Vector2(0, -10), "t": 0.0})
		var fx: Dictionary = net_fx[n]
		fx.target = target
		if int(row[4]) == 1 and fx.phase == "fly":
			fx.phase = "open"
			fx.t = 0.0
	for n in net_fx:
		var fx: Dictionary = net_fx[n]
		if not seen.has(n) and fx.phase != "back":
			fx.phase = "back"
			fx.t = 0.0
			fx.from = fx.pos


## とれた魚を、いちばん近い（その人の）網に入れる。網といっしょに船へ戻ってくる。
func _net_catch(event: Dictionary) -> void:
	var at := Vector2(event.x, event.y) * PX
	var best := -1
	var best_d := INF
	for n in net_fx:
		var fx: Dictionary = net_fx[n]
		if fx.owner in event.by and fx.pos.distance_to(at) < best_d:
			best = n
			best_d = fx.pos.distance_to(at)
	if best >= 0:
		net_fx[best].catches.append(String(event.species))


func _move_nets(dt: float) -> void:
	for n in net_fx.keys():
		var fx: Dictionary = net_fx[n]
		fx.t += dt
		match fx.phase:
			"fly":
				fx.pos = fx.pos.lerp(fx.target, minf(1.0, dt * 16.0))
				fx.spin += dt * 7.0
			"open":
				fx.pos = fx.pos.lerp(fx.target, minf(1.0, dt * 10.0))
			"back":
				# その場ですぼめてから、ロープを巻きとって船へ（はじめゆっくり、だんだん速く）。
				var k := clampf((fx.t - 0.12) / 0.45, 0.0, 1.0)
				fx.pos = (fx.from as Vector2).lerp(_mouth(fx.owner), k * k)
				if k >= 1.0:
					var mouth := _mouth(fx.owner)
					for i in (10 if fx.catches.size() > 0 else 4):
						bubbles.append({"p": mouth, "v": Vector2(randf_range(-30, 30), randf_range(-40, -5)), "t": 0.0})
					if fx.catches.size() > 0:
						recoil[fx.owner] = 0.12
					net_fx.erase(n)
	for id in recoil.keys():
		recoil[id] = maxf(0.0, float(recoil[id]) - dt)
	for puff in puffs.duplicate():
		puff.t += dt
		if puff.t > 0.3:
			puffs.erase(puff)


## ロープ：筒の口から網まで。飛ぶあいだはたるみ、開くとぴんと張り、巻きもどすときは少したるむ。
func _draw_rope(from: Vector2, to: Vector2, sag: float, color: Color) -> void:
	var mid := (from + to) / 2.0 + Vector2(0, sag)
	var pts := PackedVector2Array()
	for i in 13:
		var u := i / 12.0
		pts.append(from.lerp(mid, u).lerp(mid.lerp(to, u), u))
	lines.draw_polyline(pts, Color(Widgets.INK, 0.7), 2.4, true)
	lines.draw_polyline(pts, color, 1.2, true)


## 網の形：ふちの点（おもり）の並び。open は 0〜1 の開きぐあい。
func _net_rim(center: Vector2, radius: float, count: int, wobble: float, squash := Vector2.ONE, turn := 0.0) -> PackedVector2Array:
	var pts := PackedVector2Array()
	for i in count:
		var a := turn + TAU * i / count
		var r := radius * (1.0 + wobble * sin(clock * 6.0 + i * 1.7))
		pts.append(center + Vector2(cos(a) * squash.x, sin(a) * squash.y) * r)
	return pts


func _draw_nets() -> void:
	for n in net_fx:
		var fx: Dictionary = net_fx[n]
		var color: Color = subs[fx.owner].color if subs.has(fx.owner) else Color.WHITE
		var mouth := _mouth(fx.owner)
		var p: Vector2 = fx.pos
		var rope := Color("#e8d6a8")
		match fx.phase:
			"fly":
				_draw_rope(mouth, p, minf(12.0, fx.t * 40.0), rope)
				# たたんだ網の束：少しふくらみながら回る網のかたまりと、そのまわりの4つのおもり。うしろに水の筋。
				var swell := 6.0 + minf(2.0, fx.t * 6.0)
				lines.draw_line(p - fx.aim * 16.0, p - fx.aim * swell, Color(1, 1, 1, 0.3), 4.0, true)
				lines.draw_line(p - fx.aim * 12.0, p - fx.aim * swell, Color(1, 1, 1, 0.5), 2.0, true)
				var blob := _net_rim(p, swell, 7, 0.12, Vector2(1.0, 0.8), fx.spin)
				lines.draw_colored_polygon(blob, Color(Color("#d8e8f0"), 0.35))
				for i in blob.size():
					lines.draw_line(blob[i], blob[(i + 3) % blob.size()], Color(1, 1, 1, 0.6), 1.0, true)
				var outline := blob.duplicate()
				outline.append(blob[0])
				lines.draw_polyline(outline, Color(color, 0.95), 1.4, true)
				for i in 4:
					var w: Vector2 = p + Vector2.from_angle(fx.spin * 1.3 + i * TAU / 4.0) * (swell + 2.5)
					lines.draw_circle(w, 2.0, Color("#3a4152"))
					lines.draw_circle(w + Vector2(-0.5, -0.5), 0.7, Color(1, 1, 1, 0.7))
			"open", "back":
				var R := float(fx.get("radius", NET_RADIUS)) * PX
				var rim: PackedVector2Array
				var alpha := 1.0
				if fx.phase == "open":
					# ふわっと広がる（行きすぎて少しもどる）。
					var u := clampf(fx.t / 0.16, 0.0, 1.0)
					var spread := 1.0 + 0.18 * sin(u * PI) - (1.0 - u) * 0.75
					_draw_rope(mouth, p, 2.0, rope)
					rim = _net_rim(p, R * spread, 10, 0.06, Vector2.ONE, fx.spin)
				else:
					# すぼまって巾着の形になり、船へ引かれていく。
					var k := clampf(fx.t / 0.57, 0.0, 1.0)
					var dir: Vector2 = (mouth - p).normalized() if mouth.distance_to(p) > 1.0 else Vector2.RIGHT
					var size := lerpf(R * 0.55, 5.0, k)
					_draw_rope(mouth, p + dir * size, 5.0 * (1.0 - k), rope)
					rim = _net_rim(p, size, 8, 0.04, Vector2(1.0, 0.75), dir.angle())
					alpha = 1.0 - maxf(0.0, k - 0.85) / 0.15
				# 網目：真ん中からふちへの糸と、内側の2つの輪。
				var inner1 := PackedVector2Array()
				var inner2 := PackedVector2Array()
				for q in rim:
					inner1.append(p.lerp(q, 0.4))
					inner2.append(p.lerp(q, 0.72))
					lines.draw_line(p, q, Color(1, 1, 1, 0.45 * alpha), 1.0, true)
				for ring in [inner1, inner2]:
					var closed: PackedVector2Array = ring.duplicate()
					closed.append(ring[0])
					lines.draw_polyline(closed, Color(1, 1, 1, 0.4 * alpha), 1.0, true)
				# とれた魚（網の中で、もがく）。
				for i in fx.catches.size():
					var tex := Sheet.still(fx.catches[i])
					var s := tex.get_size()
					var fit := minf(14.0 / s.x, 10.0 / s.y)
					var wiggle := Vector2(sin(clock * 20.0 + i) * 1.5, (i - (fx.catches.size() - 1) / 2.0) * 5.0)
					lines.draw_texture_rect(tex, Rect2(p + wiggle - s * fit / 2.0, s * fit), false, Color(1, 1, 1, alpha))
				# ふちのロープ（投げた人の色）と、おもり。
				var closed_rim: PackedVector2Array = rim.duplicate()
				closed_rim.append(rim[0])
				lines.draw_polyline(closed_rim, Color(Widgets.INK, 0.6 * alpha), 2.6, true)
				lines.draw_polyline(closed_rim, Color(color, alpha), 1.4, true)
				for i in rim.size():
					if i % 2 == 0:
						lines.draw_circle(rim[i], 1.8, Color(Color("#3a4152"), alpha))


## 網を撃つ筒（潜水艇の上の前）。撃った向きを向き、撃つと少し引っこむ。撃った瞬間は口が光る。
func _draw_launchers() -> void:
	for puff in puffs:
		var k: float = puff.t / 0.3
		var c: Vector2 = puff.p + puff.aim * (2.0 + k * 6.0)
		lines.draw_circle(c, 5.0 * (1.0 - k), Color(1, 1, 1, 0.9 * (1.0 - k)))
		lines.draw_arc(c, 3.0 + k * 9.0, 0, TAU, 20, Color(1, 1, 1, 0.8 * (1.0 - k)), 1.5, true)
	for id in subs:
		var mouth := _mouth(id)
		var aim: Vector2 = aims.get(id, Vector2(_face(id), 0))
		# 前の向きと反対へ向けないように（筒は前半分だけ回る）。
		if signf(aim.x) != float(_face(id)) and absf(aim.x) > 0.1:
			aim = Vector2(_face(id), aim.y).normalized()
		var kick := float(recoil.get(id, 0.0)) / 0.18
		var base := mouth - aim * (6.0 + kick * 3.0)
		lines.draw_line(base, mouth - aim * kick * 3.0, Widgets.INK, 4.0, true)
		lines.draw_line(base, mouth - aim * kick * 3.0, Color("#9aa4b8"), 2.4, true)
		lines.draw_circle(base, 2.2, Color("#5a6478"))


func _finish(data: Dictionary) -> void:
	_impact(3, Color.WHITE if data.result == "returned" else Color("#ff4030"), true)
	if data.result == "returned":
		ui.burst("catch", Vector2(W / 2.0, H / 2.0))
	# 点の 10 分の 1 を、釣りと同じコインとしてもらう（1回だけ。記録を見るだけのときは書かない）。
	var final_score: Variant = data.get("finalScore")
	var coins := int(float(final_score if final_score != null else data.score) / 10.0)
	if coins > 0:
		Game.coins += coins
		Game.save()
	hud.show_result(data, coins)


## 手ごたえ：揺れ・ひらめき・振動（自分のことのときだけ振動）。
func _impact(level: int, color: Color, mine: bool) -> void:
	shake = maxf(shake, [0.0, 2.0, 4.0, 8.0][level])
	flash_color = color
	flash = maxf(flash, [0.0, 0.15, 0.3, 0.55][level])
	ui.shake_ui([0.0, 1.0, 3.0, 6.0][level])
	if mine:
		var ms: int = [0, 50, 120, 280][level]
		Input.start_joy_vibration(0, 0.3 * level, 0.35 * level, ms / 1000.0)
		if OS.has_feature("web") or OS.has_feature("mobile"):
			Input.vibrate_handheld(ms)


# 操作 -------------------------------------------------------------------------

func _unhandled_input(event: InputEvent) -> void:
	if latest.is_empty() or latest.status != "playing":
		return
	if event is InputEventMouseButton and event.button_index == MOUSE_BUTTON_LEFT:
		if event.pressed:
			pointer_down = true
			pointer_at = event.position
			pointer_time = 0.0
			pointer_moved = 0.0
		else:
			# 短く押してはなしたら、網を投げる（向いている方へ）。
			if pointer_down and pointer_time < 0.22 and pointer_moved < 12.0:
				_throw()
			pointer_down = false
	elif event is InputEventMouseMotion and pointer_down:
		pointer_moved += event.relative.length()
		pointer_at = event.position
	elif event.is_action_pressed("action"):
		_throw()


## 網は、いつも潜水艇の向いている方へ投げる（向きはサーバーが決める）。
func _throw() -> void:
	link.act({"type": "net"})


func _face(id: String) -> int:
	return int(subs[id].get("face", 1)) if subs.has(id) else 1


func _read_input(dt: float) -> void:
	var v := Vector2(Input.get_axis("steer_left", "steer_right"), 0.0)
	v.y = (1.0 if Input.is_action_pressed("sink") else 0.0) - (1.0 if Input.is_action_pressed("reel_up") else 0.0)
	if pointer_down:
		pointer_time += dt
		if pointer_time >= 0.22 or pointer_moved >= 12.0:
			var to := pointer_at - _to_screen(own * PX)
			if to.length() > 6.0:
				v = to / maxf(40.0, to.length())
	if v.length() > 1.0:
		v = v.normalized()
	input = v
	send_timer -= dt
	if send_timer <= 0.0 and (input.distance_to(sent_input) > 0.05 or send_timer < -0.5):
		send_timer = 1.0 / 15.0
		sent_input = input
		link.act({"type": "steer", "x": snappedf(input.x, 0.01), "y": snappedf(input.y, 0.01)})


# 毎フレーム -------------------------------------------------------------------

func _process(dt: float) -> void:
	clock += dt
	state_age += dt
	loadout_timer = maxf(0.0, loadout_timer - dt)
	if not latest.is_empty() and latest.status == "playing":
		_read_input(dt)
	_move_things(dt)
	_update_camera(dt)
	lines.queue_redraw()
	light_layer.queue_redraw()
	if _shot != "":
		_shot_timer -= dt
		if _shot_timer <= 0.0:
			get_viewport().get_texture().get_image().save_png(_shot)
			get_tree().quit()


func _move_things(dt: float) -> void:
	# 自分：手元で動かし（サーバーと同じ決まり。岩にはぶつかる）、サーバーの位置へ少しずつ寄せる。
	# 緊急浮上のあいだは操作がきかないので、サーバーの位置を追うだけ。
	var predict: bool = own_ready and subs.has(self_id) and not subs[self_id].get("emergency", false)
	if predict:
		var ease := 1.0 - exp(-dt * 5.0)
		own_v += (input * float(subs[self_id].get("speed", SUB_SPEED)) - own_v) * ease
		var stuck := rocks.blocked(own.x, own.y, SUB_RADIUS)
		var nx := clampf(own.x + own_v.x * dt, SUB_RADIUS, WORLD_W - SUB_RADIUS)
		if stuck or not rocks.blocked(nx, own.y, SUB_RADIUS):
			own.x = nx
		else:
			own_v.x = 0.0
		var ny := clampf(own.y + own_v.y * dt, 0.6, FLOOR - SUB_RADIUS)
		if stuck or not rocks.blocked(own.x, ny, SUB_RADIUS):
			own.y = ny
		else:
			own_v.y = 0.0
		var server: Vector2 = subs[self_id].target
		var gap := server - own
		own += gap * minf(1.0, dt * (3.0 if gap.length() < 3.0 else 12.0))
		subs[self_id].pos = own
	elif own_ready and subs.has(self_id):
		own = subs[self_id].pos
		own_v = subs[self_id].get("vel", Vector2.ZERO)
	for id in subs:
		var entry: Dictionary = subs[id]
		if id != self_id or not predict:
			var want: Vector2 = entry.target + entry.get("vel", Vector2.ZERO) * minf(state_age, 0.2)
			entry.pos = entry.pos.lerp(want, minf(1.0, dt * 10.0))
		var node: AnimatedSprite2D = entry.node
		node.position = (entry.pos * PX).round()
		# 網を撃った反動で、少し後ろへ。
		if float(recoil.get(id, 0.0)) > 0.0:
			node.position -= (aims.get(id, Vector2.RIGHT) as Vector2) * 3.0 * float(recoil[id]) / 0.18
		node.flip_h = int(entry.get("face", 1)) < 0
		node.visible = not entry.get("inv", false) or int(clock * 12.0) % 2 == 0
		node.speed_scale = 0.5 + (entry.get("vel", Vector2.ZERO) as Vector2).length() / SUB_SPEED * 1.5
		if randf() < dt * 6.0:
			bubbles.append({"p": entry.pos * PX + Vector2(-int(entry.get("face", 1)) * 14, 2), "v": Vector2(randf_range(-6, 6), randf_range(-24, -10)), "t": 0.0})
	for table in [fish, hazards, items]:
		for n in table:
			var e: Dictionary = table[n]
			var node: AnimatedSprite2D = e.node
			node.position = node.position.lerp(e.target, minf(1.0, dt * 9.0))
			if e.has("dir"):
				node.flip_h = int(e.dir) < 0
	# サメ：ためる（ぶるぶる・暴れる絵）・突進（口を開ける）。電気クラゲ：ためると光り、ビリビリで雷。
	for n in hazards:
		var h: Dictionary = hazards[n]
		var node: AnimatedSprite2D = h.node
		match h.kind:
			"shark":
				var phase: String = h.get("extra", "patrol")
				var anim: String = {"windup": "struggle", "dash": "bite"}.get(phase, "swim")
				if node.animation != anim:
					node.play(anim)
				if phase == "windup":
					node.position += Vector2(randf_range(-1, 1), randf_range(-1, 1))
			"shock":
				var zap: bool = h.get("extra", "") == "zap"
				node.modulate = Color(1.6, 1.6, 2.0) if zap else Color(1, 1, 1).lerp(Color(1.4, 1.3, 0.8), 0.5 + 0.5 * sin(clock * 9.0 + n))
				if zap and randf() < dt * 20.0:
					bolts.append({"c": node.position, "t": 0.0, "seed": randi()})
	_move_nets(dt)
	for b in bubbles.duplicate():
		b.t += dt
		b.p += b.v * dt
		b.v.y -= 10.0 * dt
		if b.t > 1.6:
			bubbles.erase(b)
	for b in bolts.duplicate():
		b.t += dt
		if b.t > 0.12:
			bolts.erase(b)
	shake = maxf(0.0, shake - dt * 12.0)
	flash = maxf(0.0, flash - dt * 2.5)


func _update_camera(dt: float) -> void:
	var mid := Vector2(WORLD_W / 2.0, 2.0)
	if not subs.is_empty():
		mid = Vector2.ZERO
		for id in subs:
			mid += subs[id].pos
		mid /= subs.size()
	var want := mid * PX + Vector2(0, 10)
	want.x = clampf(want.x, W / 2.0, WORLD_W * PX - W / 2.0)
	want.y = clampf(want.y, -40.0, FLOOR * PX - H / 2.0 + 40.0)
	camera.position = camera.position.lerp(want, minf(1.0, dt * 6.0))
	camera.offset = Vector2(randf_range(-1, 1), randf_range(-1, 1)) * shake
	var top_m := (camera.position.y - H / 2.0) / PX
	var depth := maxf(0.0, mid.y)
	var sky: ShaderMaterial = ocean.material
	sky.set_shader_parameter("top_m", top_m)
	sky.set_shader_parameter("time_s", clock)
	sky.set_shader_parameter("cam_x", camera.position.x - W / 2.0)
	sky.set_shader_parameter("area_tint", Color("#8fd3f0").lerp(Color("#5a7aff"), clampf(depth / 500.0, 0.0, 1.0)))
	var darkness := 0.0
	if depth > 40.0:
		darkness = clampf((depth - 40.0) / 500.0, 0.0, 0.9)
	var shade: ShaderMaterial = dark.material
	shade.set_shader_parameter("darkness", darkness)
	darkness_now = darkness
	shade.set_shader_parameter("light_radius", 70.0 + darkness * 40.0)
	var ids := subs.keys()
	if ids.size() >= 1:
		shade.set_shader_parameter("light_px", _to_screen(subs[ids[0]].pos * PX))
	if ids.size() >= 2:
		shade.set_shader_parameter("light2_px", _to_screen(subs[ids[1]].pos * PX))
		shade.set_shader_parameter("light2_on", 1.0)
	# 洞窟の中：まわりを暗くして、潜水艇のライトのまわりだけ見えるように（洞窟に目が向く）。
	rocks.update(dt, own if own_ready else mid, depth)
	cave_dim = move_toward(cave_dim, 1.0 if rocks.inside_n >= 0 else 0.0, dt * 2.5)
	if cave_dim > 0.0:
		darkness = lerpf(darkness, maxf(darkness, 0.62), cave_dim)
		shade.set_shader_parameter("darkness", darkness)
		shade.set_shader_parameter("light_radius", lerpf(70.0 + darkness * 40.0, 110.0, cave_dim))
		darkness_now = darkness
	var pm: ShaderMaterial = post.material
	pm.set_shader_parameter("focus_y", 0.5)
	pm.set_shader_parameter("focus_band", 0.35)
	pm.set_shader_parameter("tilt", 0.6)
	pm.set_shader_parameter("bloom", 0.35 + darkness * 0.6)
	pm.set_shader_parameter("vignette", 0.3 + darkness * 0.4 + cave_dim * 0.3)
	pm.set_shader_parameter("flash", flash)
	pm.set_shader_parameter("flash_color", flash_color)
	pm.set_shader_parameter("blur_all", 0.5 if over_shown else 0.0)
	hud.set_depth(depth, darkness)


func _to_screen(at: Vector2) -> Vector2:
	return at - camera.position + Vector2(W, H) / 2.0


# 描く -------------------------------------------------------------------------

func _draw_world() -> void:
	var view := Rect2(camera.position - Vector2(W, H) / 2.0, Vector2(W, H))
	# 海面。
	if view.position.y < 4.0:
		for x in range(int(view.position.x / 2.0) * 2, int(view.end.x) + 2, 2):
			var wave := roundf(sin(x * 0.08 + clock * 2.0) * 1.2)
			lines.draw_rect(Rect2(x, wave - 1, 2, 1), Color("#c8f0ff"))
			lines.draw_rect(Rect2(x, wave, 2, 1), Color("#8fd3f0"))
	# 海の底（砂と、光る植物のかわりの点）。
	var floor_y := FLOOR * PX
	if view.end.y > floor_y - 20.0:
		for x in range(int(view.position.x / 2.0) * 2, int(view.end.x) + 2, 2):
			var bump := roundf(sin(x * 0.05) * 3.0 + sin(x * 0.17) * 1.5)
			lines.draw_rect(Rect2(x, floor_y + bump, 2, 2), Color("#5a6a8a"))
			lines.draw_rect(Rect2(x, floor_y + bump + 2, 2, view.end.y - floor_y), Color("#14182c"))
	# 海のはばの端（岩のかべ）。
	for edge in [0.0, WORLD_W * PX]:
		if absf(edge - camera.position.x) < W:
			var x0: float = edge - 40.0 if edge == 0.0 else edge
			lines.draw_rect(Rect2(x0, maxf(view.position.y, 0.0), 40.0, view.end.y - maxf(view.position.y, 0.0)), Color("#1b2a5c"))
	# 網を撃つ筒と、網（ロープでつながっている）。
	_draw_launchers()
	_draw_nets()
	# 泡。
	for b in bubbles:
		var alpha := clampf(1.0 - b.t / 1.6, 0.0, 1.0)
		lines.draw_arc(b.p, 1.4, 0, TAU, 8, Color(0.85, 0.97, 1.0, 0.7 * alpha), 0.6, true)
	# 電気クラゲの雷と、ためているときの火花。
	for b in bolts:
		var rng := RandomNumberGenerator.new()
		rng.seed = b.seed
		for arm in 5:
			var a0 := rng.randf() * TAU
			var prev: Vector2 = b.c
			for k in 5:
				var next: Vector2 = b.c + Vector2.from_angle(a0 + rng.randf_range(-0.4, 0.4)) * SHOCK_RADIUS * PX * (k + 1) / 5.0
				lines.draw_line(prev, next, Color(1.0, 0.95, 0.5, 1.0 - b.t / 0.12), 1.5, true)
				prev = next
	for n in hazards:
		var h: Dictionary = hazards[n]
		var node: AnimatedSprite2D = h.node
		if h.kind == "shock" and h.get("extra", "") == "zap":
			lines.draw_arc(node.position, SHOCK_RADIUS * PX, 0, TAU, 40, Color(1.0, 0.9, 0.4, 0.5 + 0.3 * sin(clock * 40.0)), 1.5, true)
		if h.kind == "shark" and h.get("extra", "") == "windup":
			var f := Widgets.font()
			var mark := node.position + Vector2(-4, -22)
			lines.draw_string_outline(f, mark, "!", HORIZONTAL_ALIGNMENT_LEFT, -1, 16, 4, Widgets.INK)
			lines.draw_string(f, mark, "!", HORIZONTAL_ALIGNMENT_LEFT, -1, 16, Widgets.RED)
	# 潜水艇の名前と船体の棒。
	var font := Widgets.font()
	var ids := subs.keys()
	for k in ids.size():
		var id: String = ids[k]
		var entry: Dictionary = subs[id]
		var p: Vector2 = (entry.pos * PX).round()
		# 2人が近いときは、2人目の名前を上へずらして重ならないように。
		if k == 1 and (subs[ids[0]].pos * PX).distance_to(p) < 70.0:
			p.y -= 14.0
		var name: String = Game.t("sub_you") if id == self_id else _name_of(id)
		var w := font.get_string_size(name, HORIZONTAL_ALIGNMENT_LEFT, -1, 16).x
		lines.draw_string_outline(font, p + Vector2(-w / 2.0, -16), name, HORIZONTAL_ALIGNMENT_LEFT, -1, 16, 4, Widgets.INK)
		lines.draw_string(font, p + Vector2(-w / 2.0, -16), name, HORIZONTAL_ALIGNMENT_LEFT, -1, 16, entry.color)
		var hull: float = clampf(float(entry.get("hull", 100)) / float(entry.get("hull_max", 100.0)), 0.0, 1.0)
		var bar := Rect2(p + Vector2(-12, -13), Vector2(24, 3))
		lines.draw_rect(bar.grow(1), Widgets.INK)
		lines.draw_rect(Rect2(bar.position, Vector2(bar.size.x * hull, bar.size.y)), Widgets.RED.lerp(Widgets.GREEN, hull))


func _name_of(id: String) -> String:
	for p in players:
		if p.id == id:
			return String(p.name)
	for s in latest.get("subs", []):
		if s.id == id:
			return String(s.name)
	return "?"


## 暗い海でも光るもの：潜水艇の前のライト・光る魚・電気クラゲ・修理の箱・宝箱。
func _draw_lights() -> void:
	# 鉱石は、暗くなくても少し光る（洞窟の中で目立つように）。
	for n in items:
		var kind: String = items[n].kind
		if not kind.begins_with("ore-"):
			continue
		# 岩の中の洞窟にある鉱石は、その洞窟に入ったときだけ光って見える。
		if rocks.hidden(items[n].node.position / PX):
			continue
		var c: Color = ORE_GLOW.get(kind, Color.WHITE)
		var pulse := 0.75 + 0.25 * sin(clock * 3.0 + n)
		var r := 16.0 + 4.0 * pulse
		light_layer.draw_texture_rect(soft, Rect2(_to_screen(items[n].node.position) - Vector2.ONE * r, Vector2.ONE * r * 2.0), false, Color(c, (0.25 + darkness_now * 0.3) * pulse))
	var strength := clampf(darkness_now * 1.4, 0.0, 1.0)
	if strength < 0.02:
		return
	for id in subs:
		var entry: Dictionary = subs[id]
		var p := _to_screen(entry.pos * PX)
		var face := float(entry.get("face", 1))
		# 前を照らすライト（だ円の光を、いくつか前へ並べる）。
		for k in 4:
			var c := p + Vector2(face * (18.0 + k * 16.0), 0)
			var r := 10.0 + k * 7.0
			light_layer.draw_texture_rect(soft, Rect2(c - Vector2(r, r * 0.6), Vector2(r * 2.0, r * 1.2)), false, Color(1.0, 0.95, 0.7, 0.22 * strength))
	for n in hazards:
		var h: Dictionary = hazards[n]
		if h.kind == "shock":
			var zap: bool = h.get("extra", "") == "zap"
			var r := 40.0 if zap else 16.0
			light_layer.draw_texture_rect(soft, Rect2(_to_screen(h.node.position) - Vector2.ONE * r, Vector2.ONE * r * 2.0), false, Color(1.0, 0.9, 0.4, (0.8 if zap else 0.35) * maxf(strength, 0.4)))
	for n in fish:
		if fish[n].kind in ["lanternfish", "anglerfish", "barreleye"] and not rocks.hidden(fish[n].node.position / PX):
			light_layer.draw_texture_rect(soft, Rect2(_to_screen(fish[n].node.position) - Vector2.ONE * 14.0, Vector2.ONE * 28.0), false, Color(0.4, 0.9, 1.0, 0.5 * strength))
	for n in items:
		var kind: String = items[n].kind
		if kind.begins_with("ore-"):
			continue
		light_layer.draw_texture_rect(soft, Rect2(_to_screen(items[n].node.position) - Vector2.ONE * 18.0, Vector2.ONE * 36.0), false, Color(1.0, 0.85, 0.4, 0.6 * strength))
