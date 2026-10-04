class_name SubRocks
extends Node2D
## 潜水艇モードの岩と洞窟。サーバー（games/subdive.ts）が決めた四角を受けとって、
## ごつごつしたドット絵の岩に描く。自分の潜水艇の予測のために、岩の当たりも同じ決まりで調べる。
## - 岩の絵（back は洞窟の中の暗い背景で魚より下、front は岩のかべで魚より上・潜水艇より下）
## - 洞窟の中に入ると、その岩のかべが透けて、中の様子（鉱石・魚）が見える

## 岩の絵の細かさ（1 m = 4 ドット。画面では 1 ドットが 2 ピクセル）。
const RPX := 4.0
const PX := 8.0
const WORLD_W := 90.0

## 番号 → {rect, caves, open, solid, cover, cave, alpha}（rect・caves は m）。
var rocks := {}
## 絵を作るのを待っている岩（1フレームに1つずつ作る）。
var _queue: Array[int] = []
## 中に入っている洞窟の岩の番号（いなければ -1）。
var inside_n := -1
var back: Node2D
var front: Node2D
var camera: Camera2D
var clock := 0.0


func _ready() -> void:
	back = Node2D.new()
	back.z_index = 2
	back.texture_filter = CanvasItem.TEXTURE_FILTER_NEAREST
	back.draw.connect(_draw_back)
	add_child(back)
	front = Node2D.new()
	front.z_index = 4
	front.texture_filter = CanvasItem.TEXTURE_FILTER_NEAREST
	front.draw.connect(_draw_front)
	add_child(front)


## サーバーの rocks（[番号, x, y, はば, 高さ, 洞窟の四角…]）を受けとる。遠くなった岩は消す。
func sync(list: Array) -> void:
	var seen := {}
	for row in list:
		var n := int(row[0])
		seen[n] = true
		if rocks.has(n):
			continue
		var rect := Rect2(float(row[1]), float(row[2]), float(row[3]), float(row[4]))
		var caves: Array[Rect2] = []
		var i := 5
		while i + 3 < row.size():
			caves.append(Rect2(float(row[i]), float(row[i + 1]), float(row[i + 2]), float(row[i + 3])))
			i += 4
		var open := 1
		if caves.size() >= 2:
			open = 1 if caves[1].end.x > rect.end.x else -1
		rocks[n] = {"rect": rect, "caves": caves, "open": open, "alpha": 1.0}
		_queue.append(n)
	for n in rocks.keys():
		if not seen.has(n):
			rocks.erase(n)
			_queue.erase(n)


static func _in(rect: Rect2, x: float, y: float) -> bool:
	return x >= rect.position.x and x <= rect.end.x and y >= rect.position.y and y <= rect.end.y


## そこが岩の中（洞窟でない所）か（サーバーの solidAt と同じ）。
func solid_at(x: float, y: float) -> bool:
	for n in rocks:
		var r: Dictionary = rocks[n]
		if not _in(r.rect, x, y):
			continue
		var hollow := false
		for cave in r.caves:
			if _in(cave, x, y):
				hollow = true
				break
		if not hollow:
			return true
	return false


## 半径 r の潜水艇がぶつかるか（サーバーの blocked と同じ、9つの点で調べる）。
func blocked(x: float, y: float, r: float) -> bool:
	for dx in [-r, 0.0, r]:
		for dy in [-r, 0.0, r]:
			if solid_at(x + dx, y + dy):
				return true
	return false


## 洞窟の中にいる岩の番号（いなければ -1）。
func cave_at(p: Vector2) -> int:
	for n in rocks:
		var r: Dictionary = rocks[n]
		if not _in(r.rect, p.x, p.y):
			continue
		for cave in r.caves:
			if _in(cave, p.x, p.y):
				return n
	return -1


## その場所をふくむ岩の番号（洞窟の中もふくむ。なければ -1）。
func rock_of(p: Vector2) -> int:
	for n in rocks:
		if _in(rocks[n].rect, p.x, p.y):
			return n
	return -1


## 岩にかくれて見えないか（岩の中の洞窟で、自分がその洞窟にいないとき）。
func hidden(p: Vector2) -> bool:
	var n := rock_of(p)
	return n >= 0 and n != inside_n


func update(dt: float, own: Vector2, depth: float) -> void:
	clock += dt
	if not _queue.is_empty():
		var n: int = _queue.pop_front()
		if rocks.has(n):
			_make_textures(n, depth)
	inside_n = cave_at(own)
	# 入っている岩のかべは、なめらかに透ける（出ると元にもどる）。
	for n in rocks:
		var r: Dictionary = rocks[n]
		var want := 0.28 if n == inside_n else 1.0
		r.alpha = move_toward(float(r.alpha), want, dt * 3.0)
	back.queue_redraw()
	front.queue_redraw()


# 絵を作る ---------------------------------------------------------------------

## 深さで変わる岩の色（暗い → 明るい）。浅いと青みの灰色、深いと紫がかって暗い。
func _ramp(depth: float) -> Array[Color]:
	var k := clampf((depth - 60.0) / 600.0, 0.0, 1.0)
	var shallow: Array[Color] = [Color("#141a2e"), Color("#24304e"), Color("#34466a"), Color("#4c628a"), Color("#7088b0")]
	var deep: Array[Color] = [Color("#0b0c1a"), Color("#171932"), Color("#252848"), Color("#363a62"), Color("#50548a")]
	var out: Array[Color] = []
	for i in shallow.size():
		out.append(shallow[i].lerp(deep[i], k))
	return out


static func _hash(x: int, y: int, seed: int) -> float:
	var h := (x * 73856093) ^ (y * 19349663) ^ (seed * 83492791)
	return float(posmod(h, 1000)) / 1000.0


## 岩の絵を3枚作る：solid（かべ）・cover（外から見たときに洞窟をかくす岩）・cave（洞窟の中の背景）。
## 岩は、大きな石がいくつも重なった形（石ごとに明るさを変え、石と石のすきまは暗く、上から光）。
func _make_textures(n: int, _depth: float) -> void:
	var r: Dictionary = rocks[n]
	var rect: Rect2 = r.rect
	var caves: Array[Rect2] = r.caves
	var w := int(ceil(rect.size.x * RPX))
	var h := int(ceil(rect.size.y * RPX))
	# 縁のでこぼこ：大きなふくらみと、小さなぎざぎざ。
	var lumps := FastNoiseLite.new()
	lumps.seed = n
	lumps.frequency = 0.12
	lumps.fractal_octaves = 2
	# 石：セルのノイズ（石ごとの値と、石の境目までの近さ）。
	var stones := FastNoiseLite.new()
	stones.seed = n * 7 + 3
	stones.noise_type = FastNoiseLite.TYPE_CELLULAR
	stones.frequency = 0.32
	stones.fractal_type = FastNoiseLite.FRACTAL_NONE
	stones.cellular_jitter = 0.9
	stones.cellular_return_type = FastNoiseLite.RETURN_CELL_VALUE
	var seams := stones.duplicate() as FastNoiseLite
	seams.cellular_return_type = FastNoiseLite.RETURN_DISTANCE2_SUB
	var grain := FastNoiseLite.new()
	grain.seed = n * 13 + 5
	grain.frequency = 0.9
	var ramp := _ramp(rect.position.y + rect.size.y / 2.0)
	# 世界の端にくっついている辺は、ごつごつさせない（端のかべにつながる）。
	var at_left := rect.position.x <= 0.01
	var at_right := rect.end.x >= WORLD_W - 0.01
	# 1回目：どこが岩で、どこが洞窟か（0 = 水、1 = 岩、2 = 洞窟）と、石のすきまか。
	var mask := PackedByteArray()
	mask.resize(w * h)
	var seam := PackedByteArray()
	seam.resize(w * h)
	var tone := PackedFloat32Array()
	tone.resize(w * h)
	for py in h:
		var ly := (py + 0.5) / RPX
		var my := rect.position.y + ly
		for px in w:
			var lx := (px + 0.5) / RPX
			var mx := rect.position.x + lx
			# 縁は内側へ 0.2〜3 m でこぼこ。
			var jag := 0.2 + 2.4 * clampf(lumps.get_noise_2d(mx, my) * 0.9 + 0.5, 0.0, 1.0)
			var d := minf(ly, rect.size.y - ly)
			if not at_left:
				d = minf(d, lx)
			if not at_right:
				d = minf(d, rect.size.x - lx)
			if d < jag:
				continue
			var cave := false
			var cjag := 0.1 + 0.5 * clampf(lumps.get_noise_2d(mx + 300.0, my) * 0.7 + 0.5, 0.0, 1.0)
			for c in caves:
				if mx > c.position.x - cjag and mx < c.end.x + cjag and my > c.position.y - cjag and my < c.end.y + cjag:
					cave = true
					break
			var i := py * w + px
			mask[i] = 2 if cave else 1
			# 石の形は少しゆがめ（同じ形の石が並ばないように）、すきまは、ところどころ消す（大きな岩のかたまりになる）。
			var wx := mx + lumps.get_noise_2d(mx * 0.9, my * 0.9 + 50.0) * 0.9
			var wy := my + lumps.get_noise_2d(mx * 0.9 + 90.0, my * 0.9) * 0.9
			seam[i] = 1 if seams.get_noise_2d(wx, wy) > -0.84 and grain.get_noise_2d(mx * 0.35, my * 0.35) > -0.25 else 0
			tone[i] = stones.get_noise_2d(wx, wy)
	# 2回目：色をぬる。
	var solid := Image.create_empty(w, h, false, Image.FORMAT_RGBA8)
	var cover := Image.create_empty(w, h, false, Image.FORMAT_RGBA8)
	var hollow := Image.create_empty(w, h, false, Image.FORMAT_RGBA8)
	var moss := [Color("#1a6a6e"), Color("#2fae8a"), Color("#6fd6a0")]
	var coral := [Color("#a83a6a"), Color("#e06a9a"), Color("#f07a44")]
	var deep_k := clampf((rect.position.y - 60.0) / 500.0, 0.0, 1.0)
	var mouth_x: float = rect.end.x if int(r.open) == 1 else rect.position.x
	for py in h:
		for px in w:
			var i := py * w + px
			var m := mask[i]
			if m == 0:
				continue
			var mx := rect.position.x + (px + 0.5) / RPX
			var my := rect.position.y + (py + 0.5) / RPX
			# 水に面しているか（洞窟は、岩と同じにあつかう：外から見て洞窟の形が見えないように）。
			var up := _at(mask, w, h, px, py - 1)
			var down := _at(mask, w, h, px, py + 1)
			var left := _at(mask, w, h, px - 1, py)
			var right := _at(mask, w, h, px + 1, py)
			# 石の色：石ごとに3段のどれか。すきまは暗く、すきまの下（石の上の面）は明るく、すきまの上は暗め。
			var level := clampi(int((tone[i] * 0.5 + 0.5) * 2.99) + 1, 1, 3)
			var col: Color = ramp[level]
			if seam[i] == 1:
				col = ramp[0]
			elif _seam_at(seam, mask, w, h, px, py - 1) or _seam_at(seam, mask, w, h, px, py - 2):
				col = ramp[mini(level + 1, 4)]
			elif _seam_at(seam, mask, w, h, px, py + 1):
				col = ramp[maxi(level - 1, 1)]
			elif _seam_at(seam, mask, w, h, px - 1, py):
				col = col.lerp(ramp[mini(level + 1, 4)], 0.5)
			# ざらざら（ところどころ1ドット）。
			var speck := grain.get_noise_2d(mx * 3.0, my * 3.0)
			if speck > 0.55 and seam[i] == 0:
				col = col.lerp(ramp[4], 0.35)
			elif speck < -0.6 and seam[i] == 0:
				col = col.lerp(ramp[0], 0.35)
			var edge := up == 0 or down == 0 or left == 0 or right == 0
			if edge:
				# 外の縁は暗い線。上を向いた縁には、こけ（浅い）かサンゴ（深い）。
				col = ramp[0]
				if up == 0 and _hash(px, py, n + 1) < 0.5:
					var list: Array = moss if _hash(px / 3, py, n + 2) > deep_k * 0.8 else coral
					col = list[int(_hash(px, py, n + 3) * 3.0)]
					if py > 0 and _hash(px, py, n + 4) < 0.3:
						solid.set_pixel(px, py - 1, list[1])
						cover.set_pixel(px, py - 1, list[1])
			elif up == 0 or _at(mask, w, h, px, py - 2) == 0:
				col = ramp[4]
			elif down == 0 or _at(mask, w, h, px, py + 2) == 0:
				col = col.darkened(0.25)
			if m == 1:
				solid.set_pixel(px, py, col)
			else:
				# 洞窟の中：暗い背景（かべぎわは少し明るい）。
				var near_wall := up == 1 or down == 1 or left == 1 or right == 1
				var bg := Color("#080b18").lerp(Color("#18203c"), clampf(grain.get_noise_2d(mx * 0.8, my * 0.8) * 0.5 + 0.4, 0.0, 1.0))
				if near_wall:
					bg = ramp[3]
				elif _at(mask, w, h, px, py - 2) == 1 or _at(mask, w, h, px, py + 2) == 1 or _at(mask, w, h, px - 2, py) == 1 or _at(mask, w, h, px + 2, py) == 1:
					bg = ramp[1]
				hollow.set_pixel(px, py, bg)
				# 外から見たときは、同じ岩でかくす。入口から 3 m は、外からも暗い穴に見える（だんだん岩にもどる）。
				var into := absf(mx - mouth_x)
				var a := clampf((into - 1.0) / 3.0, 0.0, 1.0)
				if a > 0.0:
					cover.set_pixel(px, py, Color(col, a))
	r.solid = ImageTexture.create_from_image(solid)
	r.cover = ImageTexture.create_from_image(cover)
	r.cave = ImageTexture.create_from_image(hollow)


static func _seam_at(seam: PackedByteArray, mask: PackedByteArray, w: int, h: int, x: int, y: int) -> bool:
	if x < 0 or y < 0 or x >= w or y >= h:
		return false
	return mask[y * w + x] != 0 and seam[y * w + x] == 1


static func _at(mask: PackedByteArray, w: int, h: int, x: int, y: int) -> int:
	if x < 0 or y < 0 or x >= w or y >= h:
		return 0
	return mask[y * w + x]


# 描く -------------------------------------------------------------------------

func _view() -> Rect2:
	return Rect2(camera.position - Vector2(240, 135) - Vector2(8, 8), Vector2(496, 286))


func _draw_back() -> void:
	var view := _view()
	for n in rocks:
		var r: Dictionary = rocks[n]
		if not r.has("cave"):
			continue
		var at := Rect2(r.rect.position * PX, r.rect.size * PX)
		if at.intersects(view):
			back.draw_texture_rect(r.cave, at, false)


func _draw_front() -> void:
	var view := _view()
	for n in rocks:
		var r: Dictionary = rocks[n]
		var at := Rect2(r.rect.position * PX, r.rect.size * PX)
		if not at.intersects(view):
			continue
		if not r.has("solid"):
			# 絵ができるまでは、ただの暗い四角。
			front.draw_rect(at, Color("#1b2440"))
			continue
		var a := float(r.alpha)
		front.draw_texture_rect(r.solid, at, false, Color(1, 1, 1, a))
		# 外から見たときは洞窟をかくす（中に入ると消える）。
		var hide := clampf((a - 0.28) / 0.72, 0.0, 1.0)
		if hide > 0.0:
			front.draw_texture_rect(r.cover, at, false, Color(1, 1, 1, hide))
