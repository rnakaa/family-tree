class_name WreckPainter
extends RefCounted
## 沈没船の絵を描く（Image に、はじめの1度だけ）。3枚：
##   back：中（部屋の奥の壁・甲板と壁の切り口・家具・ランプ）と、外のマスト・帆・手すり
##   skin：手前の船腹（外板・銅板・砲門・窓・穴）。中に入ると、すける
##   sand：船のまわりにつもった砂（いちばん手前）
## 大きな面は fill_rect で、こまかい所だけ1ドットずつ描く（GDScript で速く描けるように）。

const PX := Wreck.PX
const W := Wreck.GW * Wreck.PX
const H := Wreck.GH * Wreck.PX
const CLEAR := Color(0, 0, 0, 0)

var back: Image
var skin: Image
var sand: Image
## 光るもの（絵の中の px）：{p, color, r}。
var lights: Array = []
## 外板の小さな穴（絵の中の px）。
var holes: Array = []
var grid: PackedByteArray
var rng := RandomNumberGenerator.new()
var hull: PackedVector2Array


static func mx(x_m: float) -> int:
	return int(roundf(x_m * PX))


static func my(y_m: float) -> int:
	return int(roundf((y_m - Wreck.TOP_M) * PX))


func paint(cells: PackedByteArray) -> void:
	grid = cells
	rng.seed = 1906
	for v in Wreck.HULL:
		hull.append(Vector2(v.x * PX, (v.y - Wreck.TOP_M) * PX))
	back = Image.create_empty(W, H, false, Image.FORMAT_RGBA8)
	skin = Image.create_empty(W, H, false, Image.FORMAT_RGBA8)
	sand = Image.create_empty(W, H, false, Image.FORMAT_RGBA8)
	_timber()
	for room in Wreck.ROOMS:
		_wall(room.r)
	for o in Wreck.OPENINGS:
		_opening_back(o)
	_clip(back)
	_furniture()
	_masts()
	_skin()
	_sand()


# 道具 -------------------------------------------------------------------------

func _rect(img: Image, x: int, y: int, w: int, h: int, c: Color) -> void:
	var r := Rect2i(x, y, w, h).intersection(Rect2i(0, 0, W, H))
	if r.size.x > 0 and r.size.y > 0:
		img.fill_rect(r, c)


func _dot(img: Image, x: int, y: int, c: Color) -> void:
	if x >= 0 and y >= 0 and x < W and y < H:
		img.set_pixel(x, y, c)


func _line(img: Image, a: Vector2, b: Vector2, c: Color, thick := 1) -> void:
	var steps := int(maxf(absf(b.x - a.x), absf(b.y - a.y)))
	for i in steps + 1:
		var p := a.lerp(b, float(i) / maxf(1.0, steps))
		if thick <= 1:
			_dot(img, int(p.x), int(p.y), c)
		else:
			_rect(img, int(p.x) - thick / 2, int(p.y) - thick / 2, thick, thick, c)


## たるんだ綱（2点のあいだを、まん中が sag ドット下がる線で）。
func _rope(img: Image, a: Vector2, b: Vector2, sag: float, c: Color) -> void:
	var mid := (a + b) / 2.0 + Vector2(0, sag)
	var prev := a
	for i in range(1, 17):
		var u := i / 16.0
		var p := a.lerp(mid, u).lerp(mid.lerp(b, u), u)
		_line(img, prev, p, c)
		prev = p


## 船の形の、その行（y ドット）の中の区間。
func _spans(y: float) -> Array[Vector2]:
	var xs: Array[float] = []
	var yc := y + 0.5
	for i in hull.size():
		var a := hull[i]
		var b := hull[(i + 1) % hull.size()]
		if (a.y <= yc and b.y > yc) or (b.y <= yc and a.y > yc):
			xs.append(a.x + (yc - a.y) / (b.y - a.y) * (b.x - a.x))
	xs.sort()
	var result: Array[Vector2] = []
	for i in range(0, xs.size() - 1, 2):
		result.append(Vector2(roundf(xs[i]), roundf(xs[i + 1])))
	return result


func _cell(gx: int, gy: int) -> int:
	if gx < 0 or gy < 0 or gx >= Wreck.GW or gy >= Wreck.GH:
		return Wreck.WATER
	return grid[gy * Wreck.GW + gx]


func _hash(a: int, b: int) -> float:
	return float(posmod((a * 73856093) ^ (b * 19349663), 1000)) / 1000.0


## 板の段（上から光）：ramp の中で、t（0 明るい〜1 暗い）の色。行ごとにディザでまぜる。
func _ramp(ramp: Array, t: float, row: int) -> Color:
	var v := clampf(t, 0.0, 1.0) * (ramp.size() - 1)
	var i := int(floorf(v))
	if i >= ramp.size() - 1:
		return ramp[-1]
	var bayer := [0.0, 0.5, 0.25, 0.75]
	return ramp[i + 1] if (v - i) > bayer[row % 4] else ramp[i]


# 中 ---------------------------------------------------------------------------

## 甲板・壁・船底の切り口（木の断面）。
func _timber() -> void:
	for gy in Wreck.GH:
		for gx in Wreck.GW:
			if _cell(gx, gy) != Wreck.SOLID:
				continue
			var x := gx * PX
			var y := gy * PX
			_rect(back, x, y, PX, PX, Wreck.SAND2)
			var up := _cell(gx, gy - 1) != Wreck.SOLID
			var down := _cell(gx, gy + 1) != Wreck.SOLID
			var left := _cell(gx - 1, gy) != Wreck.SOLID
			var right := _cell(gx + 1, gy) != Wreck.SOLID
			# 木目（横の線）。
			if (gx + gy) % 2 == 0:
				_rect(back, x + 1, y + 3, 5, 1, Wreck.SAND1)
			else:
				_rect(back, x + 3, y + 5, 4, 1, Wreck.SAND1)
			if up:
				_rect(back, x, y, PX, 2, Wreck.SAND3)
				if gx % 3 == 0:
					_rect(back, x + 2, y, 3, 1, Wreck.SAND4)
			if down:
				_rect(back, x, y + PX - 2, PX, 2, Wreck.SAND1)
			if left:
				_rect(back, x, y, 1, PX, Wreck.SAND3)
			if right:
				_rect(back, x + PX - 1, y, 1, PX, Wreck.SAND1)
			# 甲板の梁の切り口（年輪の四角）。
			if up and down and gx % 4 == 0:
				_rect(back, x + 1, y + 2, 6, 4, Wreck.SAND1)
				_rect(back, x + 2, y + 3, 4, 2, Wreck.SAND3)
				_dot(back, x + 3, y + 3, Wreck.SAND1)
			# 藻とフジツボ。
			if up and _hash(gx, gy) < 0.25:
				_rect(back, x + 2, y - 1, 3, 1, Wreck.TEAL2)


## 部屋の奥の壁：暗い板と、太い肋材。下のほうは水あか。
func _wall(r: Rect2i) -> void:
	var x0 := mx(r.position.x)
	var y0 := my(r.position.y)
	var w := r.size.x * PX
	var h := r.size.y * PX
	for y in range(y0, y0 + h):
		var row := y - y0
		var c := Wreck.SAND1
		if y % 4 == 3:
			c = Wreck.INK2
		elif row > h - 18 and (y % 4 == 1):
			c = Wreck.TEAL1
		_rect(back, x0, y, w, 1, c)
		# 木目。
		if y % 4 != 3:
			var k := int(_hash(y, r.position.x) * 40.0)
			var x := x0 + k
			while x < x0 + w:
				_rect(back, x, y, 4 + (x % 5), 1, Wreck.SAND2 if y % 4 == 0 else Color(Wreck.SAND1).darkened(0.25))
				x += 37 + (y * 7) % 23
	# 肋材（3 m おき。部屋をまたいでつながる位置）。
	var rib := x0 - posmod(x0, 32) + 32
	while rib < x0 + w - 4:
		_rect(back, rib, y0, 5, h, Color(Wreck.SAND2).darkened(0.25))
		_rect(back, rib, y0, 1, h, Wreck.SAND2)
		_rect(back, rib + 4, y0, 1, h, Wreck.INK2)
		# 天井の梁。
		_rect(back, rib - 2, y0, 9, 4, Wreck.SAND2)
		_rect(back, rib - 2, y0 + 3, 9, 1, Wreck.SAND1)
		rib += 32
	# 高い部屋は、下ほど暗く（水あかの帯）。
	if h > 120:
		for y in range(y0 + h / 2, y0 + h, 2):
			var k := float(y - y0 - h / 2) / (h / 2.0)
			for x in range(x0, x0 + w, 2):
				if _hash(x, y) < k * 0.35:
					_rect(back, x, y, 2, 1, Wreck.INK2 if (x + y) % 3 else Wreck.TEAL1)
	# 床の水あかと、つもった砂。
	_rect(back, x0, y0 + h - 2, w, 2, Wreck.SILVER2)
	for x in range(x0, x0 + w, 3):
		if _hash(x, y0) < 0.4:
			_rect(back, x, y0 + h - 3, 2, 1, Wreck.SILVER3)


func _opening_back(o: Dictionary) -> void:
	var r: Rect2i = o.r
	var x0 := mx(r.position.x)
	var y0 := my(r.position.y)
	var w := r.size.x * PX
	var h := r.size.y * PX
	match o.k:
		"door":
			_wall(r)
			_rect(back, x0, y0, w, h, Color(Wreck.INK2, 0.55))
			_rect(back, x0 - 1, y0, 2, h, Wreck.SAND3)
			_rect(back, x0 + w - 1, y0, 2, h, Wreck.SAND1)
			_rect(back, x0 - 1, y0 - 2, w + 2, 2, Wreck.SAND3)
		"ladder", "gap":
			_wall(r)
			_splinters(back, x0, y0, w, h, o.k == "gap")
			if o.k == "ladder":
				_ladder(x0 + 2, y0 - 3 * PX, w - 4, h + 6 * PX)
		_:
			_rect(back, x0, y0, w, h, CLEAR)
			_splinters(back, x0, y0, w, h, true)


## 折れた板の先（穴のふちから、ぎざぎざに出る）。
func _splinters(img: Image, x0: int, y0: int, w: int, h: int, big: bool) -> void:
	var n := 3 if not big else 6
	for i in n:
		var y := y0 + int(rng.randf() * maxf(1, h - 2))
		var len := rng.randi_range(2, 5 if not big else 9)
		_rect(img, x0, y, len, 2, Wreck.SAND3)
		_rect(img, x0, y + 1, len - 1, 1, Wreck.SAND1)
		var y2 := y0 + int(rng.randf() * maxf(1, h - 2))
		var len2 := rng.randi_range(2, 5 if not big else 9)
		_rect(img, x0 + w - len2, y2, len2, 2, Wreck.SAND3)
		_rect(img, x0 + w - len2 + 1, y2 + 1, len2 - 1, 1, Wreck.SAND1)
	if h <= PX:
		# 甲板の穴：上と下のふちからも、ぎざぎざ。
		for x in range(x0, x0 + w, 3):
			if rng.randf() < 0.5:
				_rect(img, x, y0, 2, rng.randi_range(1, 4), Wreck.SAND3)
			if rng.randf() < 0.5:
				var l := rng.randi_range(1, 4)
				_rect(img, x, y0 + h - l, 2, l, Wreck.SAND1)


func _ladder(x: int, y: int, w: int, h: int) -> void:
	_rect(back, x, y, 2, h, Wreck.SAND3)
	_rect(back, x + w - 2, y, 2, h, Wreck.SAND2)
	var yy := y + 3
	while yy < y + h:
		_rect(back, x, yy, w, 2, Wreck.SAND2)
		_rect(back, x, yy, w, 1, Wreck.SAND3)
		yy += 6


## 船の形の外を、すきとおらせる（手前の船腹に合わせて、なめらかなふちに）。
func _clip(img: Image) -> void:
	for y in H:
		var spans := _spans(y)
		var x := 0
		for s in spans:
			_rect(img, x, y, int(s.x) - x, 1, CLEAR)
			x = int(s.y)
		_rect(img, x, y, W - x, 1, CLEAR)


# 家具 -------------------------------------------------------------------------

func _crate(x: int, bottom: int, w: int, h: int, dark := false) -> void:
	var y := bottom - h
	var body := Wreck.SAND2 if not dark else Wreck.SAND1
	_rect(back, x, y, w, h, Wreck.INK2)
	_rect(back, x + 1, y + 1, w - 2, h - 2, body)
	_rect(back, x + 1, y + 1, w - 2, 1, Wreck.SAND3)
	# 板の筋と、斜めの補強。
	for k in range(y + 4, bottom - 2, 4):
		_rect(back, x + 1, k, w - 2, 1, Wreck.SAND1)
	_line(back, Vector2(x + 2, bottom - 3), Vector2(x + w - 3, y + 2), Wreck.SAND3)
	_rect(back, x + 1, bottom - 2, w - 2, 1, Wreck.SAND1)
	if rng.randf() < 0.4:
		_rect(back, x + 2, y + h / 2, 3, 2, Wreck.TEAL2)


func _barrel(x: int, bottom: int, w: int, h: int) -> void:
	var y := bottom - h
	for k in h:
		var bulge := int(roundf(sin(PI * (k + 0.5) / h) * 1.5))
		var xl := x + 1 - bulge
		var ww := w - 2 + bulge * 2
		_rect(back, xl, y + k, ww, 1, Wreck.SAND2)
		_rect(back, xl, y + k, 2, 1, Wreck.SAND3)
		_rect(back, xl + ww - 2, y + k, 2, 1, Wreck.SAND1)
		_dot(back, xl - 1, y + k, Wreck.INK2)
		_dot(back, xl + ww, y + k, Wreck.INK2)
	_rect(back, x, y, w, 1, Wreck.INK2)
	for hoop in [y + 2, y + h / 2, bottom - 3]:
		_rect(back, x, hoop, w, 1, Wreck.SILVER2)
	_rect(back, x + 1, y + 1, w - 2, 1, Wreck.SAND1)


## つるしたランプ（光は lights へ）。
func _lantern(x_m: float, y_m: float, color := Wreck.GOLD3, r := 48.0) -> void:
	var x := mx(x_m)
	var y := my(y_m)
	var ceiling := y - 10
	_rect(back, x, ceiling, 1, 8, Wreck.SILVER2)
	_rect(back, x - 2, y - 2, 5, 1, Wreck.SILVER2)
	_rect(back, x - 2, y - 1, 5, 6, Wreck.INK2)
	_rect(back, x - 1, y, 3, 4, color)
	_dot(back, x, y + 1, Wreck.GOLD4)
	_rect(back, x - 2, y + 5, 5, 1, Wreck.SILVER2)
	lights.append({"p": Vector2(x, y + 2), "color": color, "r": r, "flicker": true})


func _table(x: int, bottom: int, w: int) -> void:
	_rect(back, x, bottom - 11, w, 3, Wreck.SAND3)
	_rect(back, x, bottom - 9, w, 1, Wreck.SAND1)
	_rect(back, x + 2, bottom - 8, 2, 8, Wreck.SAND2)
	_rect(back, x + w - 4, bottom - 8, 2, 8, Wreck.SAND2)


func _coins(x: int, bottom: int, w: int, h: int) -> void:
	for k in h:
		var half := int((w / 2.0) * (1.0 - float(k) / h))
		var cx := x + w / 2
		_rect(back, cx - half, bottom - 1 - k, half * 2, 1, Wreck.GOLD2 if k % 2 == 0 else Wreck.GOLD1)
	for i in w:
		var gx := x + rng.randi_range(1, w - 2)
		var gy := bottom - 1 - rng.randi_range(0, h - 1)
		if back.get_pixel(clampi(gx, 0, W - 1), clampi(gy, 0, H - 1)).a > 0.5 and (back.get_pixel(gx, gy) == Wreck.GOLD2 or back.get_pixel(gx, gy) == Wreck.GOLD1):
			_dot(back, gx, gy, Wreck.GOLD3 if rng.randf() < 0.7 else Wreck.GOLD4)


func _chest(x: int, bottom: int, open := false) -> void:
	_rect(back, x, bottom - 9, 14, 9, Wreck.INK2)
	_rect(back, x + 1, bottom - 8, 12, 7, Wreck.SAND2)
	_rect(back, x + 1, bottom - 8, 12, 1, Wreck.SAND3)
	_rect(back, x + 3, bottom - 9, 1, 9, Wreck.GOLD2)
	_rect(back, x + 10, bottom - 9, 1, 9, Wreck.GOLD2)
	_rect(back, x + 6, bottom - 6, 2, 2, Wreck.GOLD3)
	if open:
		_rect(back, x, bottom - 14, 14, 4, Wreck.SAND2)
		_rect(back, x + 1, bottom - 13, 12, 1, Wreck.SAND3)
		_rect(back, x + 1, bottom - 10, 12, 2, Wreck.GOLD3)
		_dot(back, x + 4, bottom - 10, Wreck.GOLD4)
		_dot(back, x + 9, bottom - 11, Wreck.GOLD4)
	else:
		_rect(back, x, bottom - 12, 14, 3, Wreck.SAND2)
		_rect(back, x + 1, bottom - 12, 12, 1, Wreck.SAND3)


func _cannon(x: int, bottom: int, facing: int) -> void:
	# 台車。
	_rect(back, x, bottom - 6, 18, 4, Wreck.SAND2)
	_rect(back, x, bottom - 6, 18, 1, Wreck.SAND3)
	_rect(back, x + 2, bottom - 3, 4, 3, Wreck.SAND1)
	_rect(back, x + 12, bottom - 3, 4, 3, Wreck.SAND1)
	_rect(back, x + 3, bottom - 2, 2, 1, Wreck.SILVER2)
	_rect(back, x + 13, bottom - 2, 2, 1, Wreck.SILVER2)
	# 砲身（鉄）。
	var bx := x - 6 if facing < 0 else x + 2
	_rect(back, bx, bottom - 11, 22, 5, Wreck.SILVER1)
	_rect(back, bx, bottom - 11, 22, 1, Wreck.SILVER3)
	_rect(back, bx + (0 if facing < 0 else 20), bottom - 12, 2, 7, Wreck.SILVER2)
	_rect(back, bx + (21 if facing < 0 else -1), bottom - 10, 2, 3, Wreck.SILVER2)
	_rect(back, bx + 6, bottom - 9, 1, 2, Wreck.RED1)


func _balls(x: int, bottom: int) -> void:
	for row in 3:
		for k in 3 - row:
			var cx := x + k * 5 + row * 2
			var cy := bottom - 3 - row * 4
			_rect(back, cx, cy, 4, 3, Wreck.SILVER1)
			_dot(back, cx + 1, cy, Wreck.SILVER3)


func _hammock(x0: int, x1: int, y: int) -> void:
	for x in range(x0, x1):
		var u := float(x - x0) / float(x1 - x0)
		var sag := int(sin(PI * u) * 6.0)
		_rect(back, x, y + sag, 1, 3, Wreck.SILVER3 if (x / 3) % 2 == 0 else Wreck.SILVER2)
		_dot(back, x, y + sag + 3, Wreck.INK2)
	_line(back, Vector2(x0 - 4, y - 6), Vector2(x0, y), Wreck.SAND3)
	_line(back, Vector2(x1 + 3, y - 6), Vector2(x1, y), Wreck.SAND3)


func _shelf(x: int, bottom: int, w: int, h: int) -> void:
	_rect(back, x, bottom - h, w, h, Wreck.SAND1)
	_rect(back, x, bottom - h, 2, h, Wreck.SAND2)
	_rect(back, x + w - 2, bottom - h, 2, h, Wreck.SAND2)
	var colors := [Wreck.RED2, Wreck.BLUE1, Wreck.TEAL2, Wreck.GOLD1, Wreck.PURPLE2, Wreck.SAND3]
	var y := bottom - h
	while y < bottom - 6:
		_rect(back, x, y, w, 2, Wreck.SAND3)
		var bx := x + 2
		while bx < x + w - 3:
			var bh := rng.randi_range(4, 6)
			if rng.randf() < 0.85:
				_rect(back, bx, y + 8 - bh, 2, bh, colors[rng.randi() % colors.size()])
			else:
				# 倒れた本。
				_rect(back, bx, y + 6, 4, 2, colors[rng.randi() % colors.size()])
				bx += 2
			bx += 2
		y += 8


func _stove(x: int, bottom: int, top: int) -> void:
	# れんがのかまど。
	_rect(back, x, bottom - 22, 34, 22, Wreck.RED1)
	for yy in range(bottom - 22, bottom, 4):
		_rect(back, x, yy, 34, 1, Wreck.SAND1)
		var off := 0 if (yy / 4) % 2 == 0 else 4
		for xx in range(x + off, x + 34, 8):
			_rect(back, xx, yy, 1, 4, Wreck.SAND1)
		_rect(back, x + 1, yy + 1, 32, 1, Wreck.RED2)
	_rect(back, x + 9, bottom - 13, 16, 10, Wreck.INK1)
	_rect(back, x + 11, bottom - 6, 12, 3, Wreck.RED3)
	_rect(back, x + 13, bottom - 5, 8, 1, Wreck.RED4)
	lights.append({"p": Vector2(x + 17, bottom - 6), "color": Color("#f07a44"), "r": 26.0, "flicker": true})
	# 煙突。
	_rect(back, x + 13, top, 8, bottom - 22 - top, Wreck.SILVER1)
	_rect(back, x + 13, top, 1, bottom - 22 - top, Wreck.SILVER3)
	# 鍋とやかん。
	_rect(back, x + 2, bottom - 27, 8, 5, Wreck.SILVER2)
	_rect(back, x + 2, bottom - 27, 8, 1, Wreck.SILVER4)
	_rect(back, x + 25, bottom - 26, 6, 4, Wreck.GOLD1)
	_rect(back, x + 27, bottom - 28, 2, 2, Wreck.GOLD1)


func _pot(x: int, top: int, len: int) -> void:
	_rect(back, x + 3, top, 1, len, Wreck.SILVER2)
	_rect(back, x, top + len, 8, 5, Wreck.SILVER1)
	_rect(back, x, top + len, 8, 1, Wreck.SILVER3)
	_rect(back, x + 1, top + len + 5, 6, 1, Wreck.SILVER1)


func _chain(x: int, bottom: int, w: int, h: int) -> void:
	for k in h:
		var half := int((w / 2.0) * sqrt(1.0 - pow(float(k) / h, 2.0)))
		var cx := x + w / 2
		for xx in range(cx - half, cx + half, 3):
			var c := Wreck.SILVER2 if (xx + k) % 2 == 0 else Wreck.SILVER1
			_rect(back, xx, bottom - 1 - k, 2, 1, c)
			if (xx * 3 + k) % 7 == 0:
				_dot(back, xx, bottom - 1 - k, Wreck.SILVER3)
				_dot(back, xx + 1, bottom - 1 - k, Wreck.RED1)


func _sack(x: int, bottom: int) -> void:
	for k in 9:
		var half := int(5 * sin(PI * (k + 1) / 10.0) + 1)
		_rect(back, x + 6 - half, bottom - 1 - k, half * 2, 1, Wreck.SAND3 if k > 4 else Wreck.SAND2)
	_rect(back, x + 5, bottom - 11, 2, 2, Wreck.SAND1)


func _weed(img: Image, x: int, y: int, len: int, up := true) -> void:
	for k in len:
		var sway := int(roundf(sin(k * 0.5 + x) * 1.5))
		_dot(img, x + sway, y - k if up else y + k, Wreck.TEAL3 if k % 3 != 0 else Wreck.TEAL2)


func _furniture() -> void:
	# 船長室：机と海図、本だな、寝台、ランプ。船尾の窓から、青い光。
	var floor := my(90)
	_table(mx(5), floor, 46)
	_rect(back, mx(6), floor - 13, 18, 2, Wreck.SAND5)
	_rect(back, mx(6) + 4, floor - 13, 1, 1, Wreck.RED3)
	_rect(back, mx(6) + 30, floor - 15, 3, 4, Wreck.GOLD2)
	_shelf(mx(13), floor, 26, 34)
	_rect(back, mx(20), floor - 10, 48, 10, Wreck.SAND2)
	_rect(back, mx(20), floor - 10, 48, 2, Wreck.SAND3)
	_rect(back, mx(20) + 2, floor - 14, 44, 4, Wreck.RED2)
	_rect(back, mx(20) + 2, floor - 14, 10, 4, Wreck.SILVER4)
	_chest(mx(9) + 2, floor)
	_lantern(10.5, 82.6)
	lights.append({"p": Vector2(mx(2.5), my(85)), "color": Color("#6fd6a0"), "r": 44.0})
	# 調理場：かまど・つるした鍋・長いつくえ・たる。
	floor = my(102)
	_stove(mx(3), floor, my(91))
	for i in 4:
		_pot(mx(11.5) + i * 12, my(91), 6 + (i % 2) * 5)
	_table(mx(24), floor, 80)
	_rect(back, mx(24) + 4, floor - 4, 70, 2, Wreck.SAND2)
	_barrel(mx(35.5), floor, 12, 16)
	_barrel(mx(37.2), floor, 12, 16)
	_barrel(mx(36.4), floor - 16, 12, 14)
	_lantern(28.5, 92.6)
	# 砲列甲板：大砲・砲弾・ハンモック。
	floor = my(102)
	_cannon(mx(43), floor, -1)
	_balls(mx(47.5), floor)
	_cannon(mx(51), floor, -1)
	_cannon(mx(70), floor, 1)
	_balls(mx(68), floor)
	_hammock(mx(67), mx(73), my(92.5))
	_hammock(mx(46), mx(52), my(92.2))
	_lantern(56, 92.6)
	# 倉庫：木箱・縄・ふくろ。
	_crate(mx(81), floor, 24, 20)
	_crate(mx(84), floor - 20, 18, 14, true)
	_crate(mx(88), floor, 16, 14)
	for i in 3:
		_sack(mx(100) + i * 12, floor)
	_chain(mx(101), floor - 12, 18, 6)
	_lantern(91.5, 92.6)
	# 船倉：木箱の山・たる・ふくろ・くずれた板。
	floor = my(125)
	var x := mx(5)
	while x < mx(55):
		var h := rng.randi_range(2, 5)
		var y := floor
		var w := rng.randi_range(26, 40)
		for k in h:
			var ch := rng.randi_range(18, 30)
			_crate(x + rng.randi_range(-3, 3), y, w - rng.randi_range(0, 6), ch, k % 2 == 1)
			y -= ch
		x += w + rng.randi_range(4, 14)
		if rng.randf() < 0.6 and x < mx(52):
			for b in 3:
				_barrel(x + b * 14, floor, 14, 20)
			_barrel(x + 7, floor - 20, 14, 20)
			_barrel(x + 21, floor - 20, 14, 20)
			_barrel(x + 14, floor - 40, 14, 20)
			x += 48
	# 天井からたれた網と綱。
	for i in 4:
		var nx := mx(8) + i * 104
		for k in 7:
			_line(back, Vector2(nx + k * 4, my(103)), Vector2(nx + 6 + k * 2, my(103) + 40 + (k % 3) * 6), Color(Wreck.SAND3, 0.7))
		for k in range(0, 44, 6):
			_line(back, Vector2(nx, my(103) + k), Vector2(nx + 26, my(103) + k + 4), Color(Wreck.SAND3, 0.6))
	# くずれ落ちた、太い梁。
	_line(back, Vector2(mx(52), my(108)), Vector2(mx(66), my(124.5)), Wreck.SAND1, 7)
	_line(back, Vector2(mx(52), my(108)), Vector2(mx(66), my(124.5)), Wreck.SAND2, 5)
	_line(back, Vector2(mx(52), my(107.7)), Vector2(mx(66), my(124.2)), Wreck.SAND3, 1)
	# まん中の、くずれた所の下：こわれた板の山。
	for i in 10:
		var a := Vector2(mx(57) + rng.randi_range(0, 80), floor - rng.randi_range(0, 10))
		_line(back, a, a + Vector2(rng.randi_range(-14, 14), -rng.randi_range(2, 12)), Wreck.SAND3, 3)
	_lantern(30.5, 104.6)
	_lantern(48.5, 104.6)
	# 鎖の部屋：大きな錨の鎖と、巻き上げ機。
	floor = my(112)
	_chain(mx(86), floor, 60, 16)
	_chain(mx(102), floor, 34, 10)
	_rect(back, mx(76), floor - 30, 16, 30, Wreck.SAND2)
	_rect(back, mx(76), floor - 30, 3, 30, Wreck.SAND3)
	for yy in range(floor - 28, floor, 6):
		_rect(back, mx(76), yy, 16, 1, Wreck.SAND1)
	_lantern(79.5, 104.6, Wreck.GOLD3, 40.0)
	# 宝の部屋：宝箱・金貨の山・金のさかずき。金色に光る。
	floor = my(125)
	_coins(mx(73), floor, 40, 12)
	_chest(mx(77), floor - 8, true)
	_chest(mx(84), floor)
	_coins(mx(84) + 16, floor, 20, 6)
	_rect(back, mx(88), floor - 8, 4, 6, Wreck.GOLD2)
	_rect(back, mx(88) - 1, floor - 9, 6, 2, Wreck.GOLD3)
	_rect(back, mx(88) + 1, floor - 2, 2, 2, Wreck.GOLD2)
	lights.append({"p": Vector2(mx(80), my(122)), "color": Color("#ffd84a"), "r": 64.0, "flicker": true})
	# 前の船倉：大穴から砂が入り、海藻が生える。
	floor = my(125)
	for xx in range(mx(92), mx(107)):
		var hgt := int(clampf(float(xx - mx(96)) * 0.45, 0.0, 40.0))
		if hgt > 0:
			_rect(back, xx, floor - hgt, 1, hgt, Wreck.SILVER2 if hgt > 3 else Wreck.SILVER3)
			_dot(back, xx, floor - hgt, Wreck.SILVER4)
	_crate(mx(93), floor, 20, 14, true)
	for i in 6:
		_weed(back, mx(97) + i * 9, floor - int(clampf(float(i * 9 + mx(97) - mx(96)) * 0.45, 0.0, 40.0)), rng.randi_range(10, 26))
	lights.append({"p": Vector2(mx(105), my(116)), "color": Color("#6fd6a0"), "r": 46.0})
	# 船首楼：ふしぎな鐘と、巻き上げの胴。
	floor = my(90)
	_rect(back, mx(110), my(85), 1, 6, Wreck.SILVER2)
	for k in 9:
		var half := 2 + k / 2
		_rect(back, mx(110) - half, my(85) + 6 + k, half * 2 + 1, 1, Wreck.GOLD2 if k < 7 else Wreck.GOLD1)
	_dot(back, mx(110) - 1, my(85) + 8, Wreck.GOLD4)
	_rect(back, mx(102), floor - 14, 30, 14, Wreck.SAND2)
	_rect(back, mx(102), floor - 14, 30, 2, Wreck.SAND3)
	_rect(back, mx(102) + 12, floor - 14, 6, 14, Wreck.SAND1)
	lights.append({"p": Vector2(mx(110), my(87)), "color": Color("#9affee"), "r": 30.0, "flicker": true})


# 外（マスト・帆・手すり）--------------------------------------------------------

func _mast(x_m: float, bottom_m: float, top_m: float, broken := true) -> void:
	var x := mx(x_m) - 3
	var top := my(top_m)
	var bottom := my(bottom_m)
	_rect(back, x, top, 6, bottom - top, Wreck.SAND2)
	_rect(back, x, top, 2, bottom - top, Wreck.SAND3)
	_rect(back, x + 5, top, 1, bottom - top, Wreck.SAND1)
	_rect(back, x - 1, top, 1, bottom - top, Wreck.INK2)
	_rect(back, x + 6, top, 1, bottom - top, Wreck.INK2)
	for y in range(top + 12, bottom, 40):
		_rect(back, x - 1, y, 8, 2, Wreck.SILVER2)
	if broken:
		# 折れた先（ぎざぎざ）。
		for k in 6:
			_rect(back, x + k, top - (k * 7) % 5 - 1, 1, (k * 7) % 5 + 1, Wreck.SAND3)
	for k in 5:
		_weed(back, x + rng.randi_range(0, 5), top + rng.randi_range(10, bottom - top - 10), rng.randi_range(4, 12), false)


func _yard(x_m: float, y_m: float, half_m: float) -> void:
	var x0 := mx(x_m - half_m)
	var y := my(y_m)
	_rect(back, x0, y, int(half_m * 2 * PX), 4, Wreck.SAND2)
	_rect(back, x0, y, int(half_m * 2 * PX), 1, Wreck.SAND3)
	_rect(back, x0, y + 3, int(half_m * 2 * PX), 1, Wreck.INK2)


## やぶれた帆（すけた布に、穴とほつれ）。
func _sail(x0_m: float, y0_m: float, w_m: float, h_m: float, slant: float) -> void:
	var x0 := mx(x0_m)
	var y0 := my(y0_m)
	var w := int(w_m * PX)
	var h := int(h_m * PX)
	for k in h:
		var u := float(k) / h
		var xl := x0 + int(u * slant * PX)
		var ww := int(w * (1.0 - u * 0.35))
		var x := xl
		while x < xl + ww:
			var run := rng.randi_range(3, 10)
			if _hash(x / 6, k / 5 + 3) > 0.16 and u < 0.92 - _hash(x, 9) * 0.25:
				var c := Color(Wreck.SILVER4, 0.78) if (k / 6) % 3 != 2 else Color(Wreck.SILVER3, 0.8)
				_rect(back, x, y0 + k, mini(run, xl + ww - x), 1, c)
			x += run
	# 帆の筋と、藻。
	for k in range(0, w, 12):
		_line(back, Vector2(x0 + k, y0), Vector2(x0 + k + int(slant * PX * 0.8), y0 + int(h * 0.8)), Color(Wreck.SILVER3, 0.8))
	for k in 8:
		_rect(back, x0 + rng.randi_range(0, w), y0 + rng.randi_range(0, h / 2), 2, rng.randi_range(2, 6), Color(Wreck.TEAL2, 0.8))


func _rail(x0_m: float, x1_m: float, y_m: float, skip_from := -1.0, skip_to := -1.0) -> void:
	var y := my(y_m)
	var x := mx(x0_m)
	while x < mx(x1_m):
		var m := float(x) / PX
		if m < skip_from or m > skip_to:
			_rect(back, x, y - 9, 2, 9, Wreck.SAND2)
			_rect(back, x, y - 9, 1, 9, Wreck.SAND3)
			_rect(back, x, y - 11, 14, 2, Wreck.SAND3)
			_rect(back, x, y - 10, 14, 1, Wreck.SAND1)
		x += 14


func _masts() -> void:
	# 後ろのマスト（帆つき）。
	_mast(14, 80, 63)
	_yard(14, 66.5, 7)
	_sail(7.5, 67, 13, 10, 1.5)
	# まん中のマスト：折れて、上のほうは甲板にたおれている。
	_mast(52, 90, 71)
	_line(back, Vector2(mx(53), my(71.5)), Vector2(mx(82), my(89.4)), Wreck.SAND1, 7)
	_line(back, Vector2(mx(53), my(71.5)), Vector2(mx(82), my(89.4)), Wreck.SAND2, 5)
	_line(back, Vector2(mx(53), my(71.2)), Vector2(mx(82), my(89.0)), Wreck.SAND3, 1)
	_yard(68, 81.5, 4)
	# 前のマスト：見張り台つき。
	_mast(90, 90, 62)
	_rect(back, mx(86.5), my(66), 56, 4, Wreck.SAND2)
	_rect(back, mx(86.5), my(66), 56, 1, Wreck.SAND3)
	_rect(back, mx(86.5), my(64), 2, 16, Wreck.SAND2)
	_rect(back, mx(93), my(64), 2, 16, Wreck.SAND2)
	_rect(back, mx(86.5), my(64), 56, 2, Wreck.SAND3)
	_yard(90, 71, 6)
	_sail(85, 71.5, 10, 7, -1.0)
	# 船首から前へ、斜めの棒。
	_line(back, Vector2(mx(117), my(84.5)), Vector2(mx(131), my(77.5)), Wreck.SAND2, 4)
	_line(back, Vector2(mx(117), my(84.2)), Vector2(mx(131), my(77.2)), Wreck.SAND3, 1)
	# 船首の飾り（金色の像）。
	for k in 6:
		_rect(back, mx(120.5) + k, my(84.5) + k, 3, 2, Wreck.GOLD2)
	_dot(back, mx(120.5) + 1, my(84.5), Wreck.GOLD3)
	# 綱。
	var dark := Color(Wreck.SAND1, 0.9)
	_rope(back, Vector2(mx(14), my(63.5)), Vector2(mx(0.5), my(80)), 6, dark)
	_rope(back, Vector2(mx(14), my(63.5)), Vector2(mx(27.5), my(80)), 6, dark)
	_rope(back, Vector2(mx(90), my(62.5)), Vector2(mx(116), my(84)), 10, dark)
	_rope(back, Vector2(mx(90), my(62.5)), Vector2(mx(76), my(90)), 8, dark)
	_rope(back, Vector2(mx(90), my(64)), Vector2(mx(130), my(77.8)), 14, dark)
	_rope(back, Vector2(mx(52), my(72)), Vector2(mx(34), my(90)), 4, dark)
	# 切れて、たれ下がった綱。
	_rope(back, Vector2(mx(14), my(66)), Vector2(mx(20), my(76)), 3, dark)
	_rope(back, Vector2(mx(90), my(70)), Vector2(mx(96), my(80)), 2, dark)
	# 手すり。
	_rail(0.2, 27.8, 80, 9, 12)
	_rail(28, 99.8, 90, 55.5, 68)
	_rail(100.2, 116.5, 84, 108, 110)


# 手前の船腹 --------------------------------------------------------------------

func _skin() -> void:
	var wood := [Wreck.SAND3, Wreck.SAND2, Wreck.SAND2, Wreck.SAND2, Wreck.SAND1]
	var copper := [Wreck.TEAL2, Wreck.TEAL1, Wreck.TEAL1, Wreck.INK2]
	var prev: Array[Vector2] = []
	for y in H:
		var spans := _spans(y)
		var y_m := Wreck.TOP_M + float(y) / PX
		for s in spans:
			var x0 := int(s.x)
			var x1 := int(s.y)
			if x1 <= x0:
				continue
			var t := clampf((y_m - 80.0) / 39.0, 0.0, 1.0)
			if y_m >= 119.0:
				# 船底の銅板（緑青の色）。
				var c := _ramp(copper, (y_m - 119.0) / 10.0, y)
				_rect(skin, x0, y, x1 - x0, 1, c)
				var off := 0 if (y / 6) % 2 == 0 else 7
				if y % 6 == 0:
					_rect(skin, x0, y, x1 - x0, 1, Wreck.TEAL1)
				else:
					var x := x0 + off
					while x < x1:
						_dot(skin, x, y, Wreck.TEAL1)
						x += 14
				# 銅がはがれた所。
				if _hash(y / 5, 3) < 0.3:
					var px0 := x0 + int(_hash(y / 5, 4) * (x1 - x0))
					_rect(skin, px0, y, 6 + int(_hash(y / 5, 6) * 14), 1, Wreck.SAND1)
			else:
				var c := _ramp(wood, t, y)
				if y % 4 == 3:
					c = Color(c).darkened(0.35)
				elif y % 4 == 0:
					c = Color(c).lightened(0.12)
				_rect(skin, x0, y, x1 - x0, 1, c)
				# 板のつぎ目と木目。
				if y % 4 != 3:
					var x := x0 + int(_hash(y / 4, 1) * 52.0)
					while x < x1:
						_dot(skin, x, y, Color(c).darkened(0.45))
						x += 52
					var g := x0 + int(_hash(y, 2) * 30.0)
					while g < x1:
						_rect(skin, g, y, mini(3 + int(_hash(g, y) * 6.0), x1 - g), 1, Color(c).darkened(0.18))
						g += 23 + int(_hash(g, y) * 30.0)
			# 上のふち（光が当たる）と、左右のふち。
			var top_edge := _difference(Vector2(x0, x1), prev)
			for e in top_edge:
				_rect(skin, int(e.x), y, int(e.y - e.x), 1, Wreck.SAND4 if y_m < 119.0 else Wreck.TEAL4)
				if y > 0:
					_rect(skin, int(e.x), y - 1, int(e.y - e.x), 1, Wreck.INK1)
			_dot(skin, x0, y, Wreck.INK1)
			_dot(skin, x1 - 1, y, Wreck.INK1)
		prev = spans
	# 腰の太い帯（ウェール）。
	for band in [89.6, 101.6, 112.6]:
		var y := my(band)
		for k in range(0, 6):
			var spans := _spans(y + k)
			for s in spans:
				var c := Wreck.INK2 if k > 1 else (Wreck.SAND3 if k == 0 else Wreck.SAND1)
				_rect(skin, int(s.x) + 1, y + k, int(s.y - s.x) - 2, 1, c)
	# 船尾楼：金のかざりの線と、窓の列（中が見える）。
	_rect(skin, mx(0.5), my(80) + 2, mx(27), 2, Wreck.GOLD1)
	_rect(skin, mx(0.5), my(80) + 2, mx(27), 1, Wreck.GOLD2)
	for i in 5:
		var wx := mx(4) + i * 40
		_window(wx, my(83), 22, 26)
	# 船首楼の小窓。
	_window(mx(104), my(86), 14, 12)
	_window(mx(110), my(86), 12, 12)
	# 砲門（ふたがあいて、大砲がのぞく）。
	for gx in [44.0, 52.0, 70.0, 84.0, 98.0]:
		_gunport(mx(gx), my(94.5), gx in [44.0, 52.0, 70.0])
	# 丸い窓（船倉）。
	for gx in [10.0, 22.0, 34.0, 46.0, 76.0, 88.0, 100.0]:
		_porthole(mx(gx), my(107))
	# 大きな穴：まん中のくずれた所と、船首の大穴。小さな穴も（ウツボのすみか）。
	_hole(mx(61.5), my(97), 64.0, 58.0, 11)
	_hole(mx(111), my(114), 50.0, 50.0, 12)
	for h in [Vector2(30, 112), Vector2(16, 96), Vector2(50, 118), Vector2(82, 110), Vector2(66, 116)]:
		var p := Vector2(mx(h.x), my(h.y))
		_hole(int(p.x), int(p.y), rng.randf_range(7.0, 10.0), rng.randf_range(6.0, 8.0), 4)
		holes.append(p)
	# フジツボと、たれた藻・さび。
	for i in 260:
		var x := rng.randi_range(0, W - 1)
		var y := rng.randi_range(my(80), my(127))
		if skin.get_pixel(x, y).a < 0.5:
			continue
		if rng.randf() < 0.5:
			_rect(skin, x, y, 2, 2, Wreck.SILVER3)
			_dot(skin, x, y, Wreck.SILVER4)
		else:
			var len := rng.randi_range(3, 12)
			for k in len:
				if skin.get_pixel(x, mini(H - 1, y + k)).a > 0.5:
					_dot(skin, x, y + k, Wreck.TEAL2 if k % 3 else Wreck.TEAL3)
	# 藻と、よごれのまだら（まわりの色に、少しずつまぜる）。
	for i in 34:
		var bx := rng.randi_range(0, W - 1)
		var by := rng.randi_range(my(82), my(126))
		var rx := rng.randi_range(14, 46)
		var ry := rng.randi_range(5, 14)
		var tint := Wreck.TEAL1 if rng.randf() < 0.6 else Wreck.INK2
		var amount := rng.randf_range(0.25, 0.45)
		for yy in range(by - ry, by + ry):
			for xx in range(bx - rx, bx + rx):
				if xx < 0 or yy < 0 or xx >= W or yy >= H:
					continue
				var u := pow(float(xx - bx) / rx, 2.0) + pow(float(yy - by) / ry, 2.0)
				if u > 1.0 or (u > 0.6 and _hash(xx, yy) < u):
					continue
				var c := skin.get_pixel(xx, yy)
				if c.a > 0.5:
					skin.set_pixel(xx, yy, c.lerp(tint, amount))
	# 甲板のふちから、海藻がたれる。
	for x in range(mx(1), mx(116), 5):
		if _hash(x, 5) < 0.5:
			var top := my(90.4) if x > mx(28) and x < mx(100) else (my(80.4) if x <= mx(28) else my(84.4))
			_weed(skin, x, top + 1, rng.randi_range(3, 14), false)


func _window(x: int, y: int, w: int, h: int) -> void:
	_rect(skin, x - 2, y - 2, w + 4, h + 4, Wreck.GOLD1)
	_rect(skin, x - 2, y - 2, w + 4, 1, Wreck.GOLD2)
	_rect(skin, x, y, w, h, CLEAR)
	# 割れた格子。
	_rect(skin, x + w / 2, y, 1, h / 2 + 2, Wreck.SAND2)
	_rect(skin, x, y + h / 3, w / 2 - 2, 1, Wreck.SAND2)
	_dot(skin, x + 2, y + 2, Color(Wreck.TEAL4, 0.8))


func _gunport(x: int, y: int, cannon: bool) -> void:
	_rect(skin, x - 1, y - 1, 16, 15, Wreck.INK2)
	_rect(skin, x, y, 14, 13, Wreck.INK1)
	if cannon:
		_rect(skin, x + 3, y + 3, 8, 7, Wreck.SILVER1)
		_rect(skin, x + 5, y + 5, 4, 3, Wreck.INK1)
		_dot(skin, x + 4, y + 3, Wreck.SILVER3)
	# ななめに落ちかけた、ふた。
	_line(skin, Vector2(x - 1, y - 2), Vector2(x + 14, y - 7), Wreck.SAND2, 3)
	_line(skin, Vector2(x - 1, y - 3), Vector2(x + 14, y - 8), Wreck.SAND3, 1)
	# さびの筋。
	_rect(skin, x + 6, y + 14, 1, rng.randi_range(6, 16), Wreck.RED1)


func _porthole(x: int, y: int) -> void:
	for k in range(-5, 6):
		var half := int(sqrt(maxf(0.0, 25.0 - k * k)))
		_rect(skin, x - half, y + k, half * 2 + 1, 1, Wreck.GOLD1)
	for k in range(-3, 4):
		var half := int(sqrt(maxf(0.0, 9.0 - k * k)))
		_rect(skin, x - half, y + k, half * 2 + 1, 1, Wreck.INK1)
	_dot(skin, x - 1, y - 2, Color(Wreck.TEAL4, 0.9))
	_rect(skin, x - 4, y - 5, 4, 1, Wreck.GOLD2)
	_rect(skin, x, y + 6, 1, rng.randi_range(5, 12), Wreck.RED1)


## ぎざぎざの穴（すける）。ふちは暗く、折れた板の先が出る。
func _hole(cx: int, cy: int, rx: float, ry: float, jag: int) -> void:
	for k in range(-int(ry), int(ry) + 1):
		var u := float(k) / ry
		var half := rx * sqrt(maxf(0.0, 1.0 - u * u))
		var nl := half + (_hash(k + cx, 1) - 0.5) * jag
		var nr := half + (_hash(k + cx, 2) - 0.5) * jag
		var x0 := int(cx - nl)
		var x1 := int(cx + nr)
		if x1 <= x0:
			continue
		var edge_l := x0 - 1 >= 0 and skin.get_pixel(x0 - 1, clampi(cy + k, 0, H - 1)).a > 0.5
		var edge_r := x1 < W and skin.get_pixel(x1, clampi(cy + k, 0, H - 1)).a > 0.5
		_rect(skin, x0, cy + k, x1 - x0, 1, CLEAR)
		if edge_l:
			_dot(skin, x0 - 1, cy + k, Wreck.INK1)
		if edge_r:
			_dot(skin, x1, cy + k, Wreck.INK1)
		if not edge_l or not edge_r:
			continue
		if k % 4 == 0 and _hash(k, cx) < 0.5:
			var len := 2 + int(_hash(k, cx + 1) * jag * 0.6)
			_rect(skin, x0, cy + k, len, 2, Wreck.SAND3)
			_rect(skin, x0, cy + k + 1, len, 1, Wreck.SAND1)
		if k % 4 == 2 and _hash(k, cx + 2) < 0.5:
			var len := 2 + int(_hash(k, cx + 3) * jag * 0.6)
			_rect(skin, x1 - len, cy + k, len, 2, Wreck.SAND3)
			_rect(skin, x1 - len, cy + k + 1, len, 1, Wreck.SAND1)


## 区間 a のうち、prev のどれにも入っていない所（上のふち）。
func _difference(a: Vector2, prev: Array[Vector2]) -> Array[Vector2]:
	var parts: Array[Vector2] = [a]
	for p in prev:
		var next: Array[Vector2] = []
		for q in parts:
			if p.y <= q.x or p.x >= q.y:
				next.append(q)
				continue
			if p.x > q.x:
				next.append(Vector2(q.x, p.x))
			if p.y < q.y:
				next.append(Vector2(p.y, q.y))
		parts = next
	return parts


# 砂 ---------------------------------------------------------------------------

func _sand() -> void:
	var ground := Color(Game.area_by_id.wreck.ground)
	var keel := my(125.4)
	for x in range(0, W, 2):
		var x_m := float(Wreck.LEFT_M) + (x + 1.0) / PX
		var fy := int(Game.floor_at(x_m) * PX) - Wreck.TOP_M * PX
		var rel := float(x) / PX
		# 船のはしに、砂の山。まん中は、うすく。
		var mound := 10.0 + 10.0 * exp(-pow((rel - 3.0) / 8.0, 2.0)) + 14.0 * exp(-pow((rel - 108.0) / 9.0, 2.0)) + sin(rel * 0.9) * 2.0
		var top := fy - int(mound)
		if rel > 3.0 and rel < 108.0:
			top = maxi(top, keel)
		if top >= H:
			continue
		_rect(sand, x, top, 2, 2, ground.lightened(0.35))
		_rect(sand, x, top + 2, 2, 2, ground.lightened(0.15))
		var mid_end := mini(H, fy + 22)
		_rect(sand, x, top + 4, 2, maxi(0, mid_end - top - 4), ground)
		if fy + 22 < H:
			_rect(sand, x, fy + 22, 2, H - fy - 22, ground.darkened(0.45))
		if _hash(x, 11) < 0.3:
			_rect(sand, x, top + 5 + int(_hash(x, 12) * 10), 2, 2, ground.darkened(0.25))
		if _hash(x, 13) < 0.06:
			_weed(sand, x, top, rng.randi_range(4, 10))
