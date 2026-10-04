class_name Ambient
extends Node2D
## まわりの生きもの（釣れない。見るだけ）：場所ごとに、ときどき出る。
##   港・海藻の森・サンゴ礁・沈没船・火山：魚のむれが横切る
##   サンゴ礁：マンタやウミガメが頭の上を通る　海藻の森：海面にラッコ
##   大海溝：遠くをクジラの大きな影が通る・光るクラゲの群れ・光るハダカイワシのむれ
##   沈没船：船腹の穴から、ウツボが顔を出す
## 数は少なく（むれでも十数匹）、画面の外へ出たら消す。

## むれになる魚（場所ごと）。
const SCHOOLS := {
	"harbor": ["horse-mackerel", "sanma", "sillago"],
	"kelp": ["horse-mackerel", "rockfish", "sillago"],
	"reef": ["blue-tang", "pennant-coralfish", "butterflyfish", "clownfish"],
	"wreck": ["cardinalfish", "horse-mackerel", "mackerel"],
	"volcano": ["alfonsino", "lanternfish"],
	"trench": ["lanternfish", "barreleye"],
}

var random: RandomNumberGenerator
var timer := 5.0
var moray_timer := 3.0
## main がトーストに出す言葉の鍵（出したら main が空にする）。
var told := ""
var _told := {}
var schools: Array[Dictionary] = []
var passers: Array[Dictionary] = []
var blooms: Array[Dictionary] = []
var moray: Dictionary = {}
## 沈没船の船腹の小さな穴（世界の px。main がわたす）。
var holes: Array[Vector2] = []
var _mask: Texture2D
## 開発用：次に出すもの（whale・manta・bloom・school・otter・turtle）。
var force := ""


func setup(r: RandomNumberGenerator) -> void:
	random = r
	var gradient := Gradient.new()
	gradient.set_color(0, Color(1, 1, 1, 1))
	gradient.set_color(1, Color(1, 1, 1, 0))
	gradient.add_point(0.7, Color(1, 1, 1, 1))
	var texture := GradientTexture2D.new()
	texture.gradient = gradient
	texture.fill = GradientTexture2D.FILL_RADIAL
	texture.fill_from = Vector2(0.5, 0.5)
	texture.fill_to = Vector2(1.0, 0.5)
	texture.width = 32
	texture.height = 32
	_mask = texture


func clear() -> void:
	for s in schools:
		for f in s.fish:
			f.queue_free()
	schools.clear()
	for p in passers:
		p.node.queue_free()
	passers.clear()
	for b in blooms:
		for j in b.jellies:
			j.queue_free()
	blooms.clear()
	if not moray.is_empty():
		moray.clip.queue_free()
		moray = {}
	_told.clear()


func update(dt: float, view: Rect2, area: String, under: bool, lure: Vector2, time_of_day: String) -> void:
	if not under:
		if not (schools.is_empty() and passers.is_empty() and blooms.is_empty() and moray.is_empty()):
			clear()
		timer = random.randf_range(3.0, 7.0)
		return
	timer -= dt
	if timer <= 0.0:
		timer = random.randf_range(9.0, 18.0)
		_event(view, area, lure, time_of_day)
	_update_schools(dt, view)
	_update_passers(dt, view, lure)
	_update_blooms(dt, view)
	_update_moray(dt, view, area, lure)


func _say(key: String) -> void:
	if not _told.has(key):
		_told[key] = true
		told = key


## 場所に合わせて、1つ出す。
func _event(view: Rect2, area: String, lure: Vector2, time_of_day: String) -> void:
	var depth := lure.y / 8.0
	var roll := random.randf()
	if force != "":
		var kind := force
		force = ""
		match kind:
			"whale":
				_passer("sperm-whale", view, lure.y + 90.0, 22.0, Color(0.03, 0.05, 0.12, 0.7), 1.8, -3)
				_say("ambient_whale")
			"manta":
				_passer("manta", view, lure.y - 70.0, 34.0, Color.WHITE, 1.0, 3)
			"turtle":
				_passer("sea-turtle", view, lure.y - 40.0, 26.0, Color.WHITE, 1.0, 3)
			"otter":
				_passer("sea-otter", view, 8.0, 14.0, Color.WHITE, 1.0, 3)
			"bloom":
				_bloom(view, lure)
			_:
				var list: Array = SCHOOLS.get(area, ["horse-mackerel"])
				_school(list[0], view, lure)
		return
	match area:
		"reef":
			if roll < 0.35:
				_passer("manta", view, lure.y - random.randf_range(50.0, 90.0), 34.0, Color.WHITE, 1.0, 3)
				_say("ambient_manta")
				return
			if roll < 0.5:
				_passer("sea-turtle", view, lure.y - random.randf_range(20.0, 60.0), 26.0, Color.WHITE, 1.0, 3)
				return
		"kelp":
			if depth < 14.0 and roll < 0.4:
				_passer("sea-otter", view, 8.0, 14.0, Color.WHITE, 1.0, 3)
				return
			if time_of_day == "night" and roll < 0.6:
				_bloom(view, lure)
				return
		"trench":
			if depth > 300.0 and roll < 0.35:
				var id := "sperm-whale" if random.randf() < 0.6 else "blue-whale"
				_passer(id, view, lure.y + random.randf_range(60.0, 110.0), 22.0, Color(0.03, 0.05, 0.12, 0.7), 1.8, -3)
				_say("ambient_whale")
				return
			if depth > 150.0 and roll < 0.65:
				_bloom(view, lure)
				_say("ambient_bloom")
				return
	var kinds: Array = SCHOOLS.get(area, [])
	# 沈没船の中では、むれは通らない（壁の中を泳いでしまうので）。
	if not kinds.is_empty() and not Wreck.inside(lure):
		_school(kinds[random.randi() % kinds.size()], view, lure)


## 魚のむれ：画面の横から入り、うねりながら横切る。
func _school(id: String, view: Rect2, lure: Vector2) -> void:
	var dir := 1.0 if random.randf() < 0.5 else -1.0
	var y := lure.y + random.randf_range(-70.0, 50.0)
	var x := view.position.x - 60.0 if dir > 0.0 else view.end.x + 60.0
	if y < 24.0 or y > Seabed.floor_y(x) - 30.0 or y > Seabed.floor_y(lure.x) - 30.0:
		return
	if Wreck.solid(Vector2(x, y), 30.0) or Wreck.solid(Vector2(lure.x, y), 20.0):
		return
	var n := random.randi_range(9, 15)
	var fish: Array[AnimatedSprite2D] = []
	var offsets: Array[Vector3] = []
	for i in n:
		var f := AnimatedSprite2D.new()
		f.sprite_frames = Sheet.frames(id)
		f.play("swim")
		f.frame = random.randi() % 4
		f.speed_scale = random.randf_range(0.9, 1.3)
		f.flip_h = dir < 0.0
		f.z_index = 3
		add_child(f)
		fish.append(f)
		offsets.append(Vector3(random.randf_range(-46.0, 46.0), random.randf_range(-16.0, 16.0), random.randf() * TAU))
	schools.append({"fish": fish, "off": offsets, "c": Vector2(x, y), "v": Vector2(dir * random.randf_range(38.0, 56.0), 0.0), "t": 0.0, "id": id})
	_say("ambient_school")


func _update_schools(dt: float, view: Rect2) -> void:
	for s in schools.duplicate():
		s.t += dt
		s.c += s.v * dt
		s.c.y += sin(s.t * 0.7) * 6.0 * dt
		for i in s.fish.size():
			var o: Vector3 = s.off[i]
			var wave := Vector2(sin(s.t * 1.6 + o.z) * 5.0, sin(s.t * 2.1 + o.z * 1.3) * 3.0)
			s.fish[i].position = (s.c + Vector2(o.x, o.y + sin(s.t * 1.2 + o.x * 0.05) * 6.0) + wave).round()
		if (s.v.x > 0.0 and s.c.x > view.end.x + 120.0) or (s.v.x < 0.0 and s.c.x < view.position.x - 120.0) or s.t > 30.0:
			for f in s.fish:
				f.queue_free()
			schools.erase(s)


## 大きな生きものが1匹、横切る（クジラは、遠くの大きな影）。
func _passer(id: String, view: Rect2, y: float, speed: float, tint: Color, scale_k: float, z: int) -> void:
	for p in passers:
		if p.id == id:
			return
	var dir := 1.0 if random.randf() < 0.5 else -1.0
	var node := AnimatedSprite2D.new()
	node.sprite_frames = Sheet.frames(id)
	node.play("swim")
	node.flip_h = dir < 0.0
	node.modulate = tint
	node.scale = Vector2.ONE * scale_k
	node.z_index = z
	var half := node.sprite_frames.get_frame_texture("swim", 0).get_width() * scale_k / 2.0
	node.position = Vector2(view.position.x - half - 10.0 if dir > 0.0 else view.end.x + half + 10.0, maxf(8.0, y))
	add_child(node)
	# 海面のラッコ以外は、ルアーの深さに、ゆっくりついてくる（見のがさないように）。
	passers.append({"id": id, "node": node, "v": Vector2(dir * speed, 0.0), "t": 0.0, "half": half, "dy": y - (view.position.y + view.size.y * 0.5), "fixed": id == "sea-otter"})


func _update_passers(dt: float, view: Rect2, lure: Vector2) -> void:
	for p in passers.duplicate():
		p.t += dt
		p.node.position += p.v * dt
		p.node.position.y += sin(p.t * 0.5) * 4.0 * dt
		if not p.fixed:
			var want: float = view.position.y + view.size.y * 0.5 + p.dy
			p.node.position.y = lerpf(p.node.position.y, want, minf(1.0, dt * 1.5))
		if (p.v.x > 0.0 and p.node.position.x > view.end.x + p.half + 40.0) or (p.v.x < 0.0 and p.node.position.x < view.position.x - p.half - 40.0) or p.t > 60.0:
			p.node.queue_free()
			passers.erase(p)


## 光るクラゲの群れ（さわっても、しびれない。ゆっくり上へ）。
func _bloom(view: Rect2, lure: Vector2) -> void:
	if not blooms.is_empty():
		return
	var center := Vector2(lure.x + random.randf_range(-120.0, 120.0), lure.y + random.randf_range(40.0, 110.0))
	var jellies: Array[AnimatedSprite2D] = []
	for i in random.randi_range(10, 16):
		var j := AnimatedSprite2D.new()
		j.sprite_frames = Sheet.frames("jellyfish")
		j.play("drift")
		j.frame = random.randi() % 4
		j.position = center + Vector2(random.randf_range(-110.0, 110.0), random.randf_range(-50.0, 50.0))
		j.modulate = Color(0.75, 1.0, 1.0, 0.75) if i % 3 else Color(1.0, 0.7, 1.0, 0.75)
		j.set_meta("phase", random.randf() * TAU)
		j.z_index = 2
		add_child(j)
		jellies.append(j)
	blooms.append({"jellies": jellies, "t": 0.0})


func _update_blooms(dt: float, view: Rect2) -> void:
	for b in blooms.duplicate():
		b.t += dt
		for j in b.jellies:
			var ph: float = j.get_meta("phase")
			j.position += Vector2(sin(b.t * 0.4 + ph) * 4.0, -5.0 - sin(b.t * 1.2 + ph) * 3.0) * dt
		if b.t > 22.0 or not view.grow(200.0).has_point(b.jellies[0].position):
			for j in b.jellies:
				j.queue_free()
			blooms.erase(b)


## ウツボ：沈没船の船腹の小さな穴から、顔を出しては、ひっこむ（穴の形で切りぬく）。
func _update_moray(dt: float, view: Rect2, area: String, lure: Vector2) -> void:
	if not moray.is_empty():
		moray.t += dt
		var k: float = moray.t / 4.5
		var out := smoothstep(0.0, 0.25, k) * (1.0 - smoothstep(0.7, 1.0, k))
		moray.fish.position = Vector2(-26.0 + out * 16.0, 0.0)
		moray.fish.play("bite" if fmod(moray.t, 1.2) < 0.4 and out > 0.8 else "swim")
		if moray.t > 4.5:
			moray.clip.queue_free()
			moray = {}
		return
	if area != "wreck" or Wreck.inside(lure):
		return
	moray_timer -= dt
	if moray_timer > 0.0:
		return
	moray_timer = random.randf_range(4.0, 9.0)
	for h in holes:
		if view.grow(-20.0).has_point(h):
			var clip := Sprite2D.new()
			clip.texture = _mask
			clip.scale = Vector2.ONE * 0.6
			clip.clip_children = CanvasItem.CLIP_CHILDREN_ONLY
			clip.position = h
			clip.z_index = 1
			clip.z_as_relative = false
			add_child(clip)
			var fish := AnimatedSprite2D.new()
			fish.sprite_frames = Sheet.frames("moray")
			fish.play("swim")
			fish.scale = Vector2.ONE / 0.6
			clip.add_child(fish)
			moray = {"clip": clip, "fish": fish, "t": 0.0}
			return


## 光るものの光（クラゲ・光る魚のむれ）。暗さの上に、足し算で描く。
func draw_lights(layer: Node2D, soft: Texture2D, origin: Vector2, strength: float) -> void:
	if strength <= 0.05:
		return
	for b in blooms:
		for j in b.jellies:
			var r := 12.0 + sin(b.t * 2.0 + float(j.get_meta("phase"))) * 3.0
			var c := Color(0.3, 1.0, 0.9, 0.5 * strength) if j.modulate.r < 0.9 else Color(1.0, 0.4, 0.9, 0.5 * strength)
			layer.draw_texture_rect(soft, Rect2(j.position - origin - Vector2.ONE * r, Vector2.ONE * r * 2.0), false, c)
	# クジラ：プランクトンの光で、青くうっすらと形が見える。
	for p in passers:
		if p.id in ["sperm-whale", "blue-whale"]:
			var node: AnimatedSprite2D = p.node
			var tex := node.sprite_frames.get_frame_texture(node.animation, node.frame)
			var size := tex.get_size() * node.scale
			var rect := Rect2(node.position - origin - size / 2.0, size)
			if node.flip_h:
				rect = Rect2(rect.position + Vector2(size.x, 0), Vector2(-size.x, size.y))
			layer.draw_texture_rect(tex, rect, false, Color(0.12, 0.3, 0.5, 0.45 * strength))
	for s in schools:
		if s.id in ["lanternfish", "barreleye"]:
			for f in s.fish:
				layer.draw_texture_rect(soft, Rect2(f.position - origin - Vector2.ONE * 6.0, Vector2.ONE * 12.0), false, Color(0.4, 0.9, 1.0, 0.45 * strength))
