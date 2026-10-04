class_name Wreck
extends Node2D
## 沈没船：沈没船の海の底に横たわる、大きな帆船（長さ 120 m、高さ 50 m）。
## 中は部屋に分かれていて、ルアーで探検できる（船長室・調理場・砲列甲板・倉庫・船倉・錨の鎖の部屋・
## 宝の部屋・前の船倉・船首楼）。壁と甲板は固く、ルアーは通れない。入り口は、こわれた船尾の窓・
## ハッチ・くずれた甲板・船首の大穴。部屋どうしは、戸口・はしご・穴でつながる。
## 中に入ると、手前の船腹（外板）がすけて、中が見える（main が inside() を見て、まわりを暗くする）。
##
## 当たりは 1 m（8 px）のマス。絵は、はじめに1度だけ Image に描く（1 マス = 8 ドット）。
## 横の位置は、船からの距離（m）。たては、深さ（m）。

const PX := 8
## 船尾（左のはし）の、船からの距離（m）。
const LEFT_M := 262
## 絵とマスの上のふちの深さ（m）。マストの先より上。
const TOP_M := 58
const GW := 132
const GH := 78

## マスの中身。
const WATER := 0
const SOLID := 1
const ROOM := 2

## 船の形（x は船尾からの m、y は深さ m）。船尾楼・中央の甲板・船首楼・船首・船底。
const HULL := [
	Vector2(0, 80), Vector2(28, 80), Vector2(28, 90), Vector2(100, 90), Vector2(100, 84), Vector2(117, 84),
	Vector2(121, 83.5), Vector2(120.5, 88), Vector2(119.5, 95), Vector2(117.5, 104), Vector2(114.5, 113),
	Vector2(110.5, 121), Vector2(106, 126.5), Vector2(100, 128.5), Vector2(12, 128.5), Vector2(5, 127),
	Vector2(1.5, 122), Vector2(0, 112),
]

## 部屋（x・y・はば・高さ、m）。
const ROOMS := [
	{"id": "cabin", "r": Rect2i(2, 81, 25, 9)},
	{"id": "forecastle", "r": Rect2i(101, 85, 14, 5)},
	{"id": "galley", "r": Rect2i(2, 91, 38, 11)},
	{"id": "gundeck", "r": Rect2i(42, 91, 36, 11)},
	{"id": "store", "r": Rect2i(80, 91, 30, 11)},
	{"id": "hold", "r": Rect2i(4, 103, 66, 22)},
	{"id": "cable", "r": Rect2i(72, 103, 36, 9)},
	{"id": "vault", "r": Rect2i(72, 113, 18, 12)},
	{"id": "forehold", "r": Rect2i(92, 113, 15, 12)},
]

## 入り口と、部屋のあいだの通り道。
## window（船尾の窓）・hatch（甲板の口）・breach（大穴）は外へ。door（戸口）・ladder（はしご）・gap（穴）は部屋どうし。
const OPENINGS := [
	{"k": "window", "r": Rect2i(0, 83, 2, 4)},
	{"k": "door", "r": Rect2i(27, 85, 1, 5)},
	{"k": "door", "r": Rect2i(100, 86, 1, 4)},
	{"k": "hatch", "r": Rect2i(44, 90, 5, 1)},
	{"k": "hatch", "r": Rect2i(84, 90, 4, 1)},
	{"k": "breach", "r": Rect2i(57, 90, 9, 1)},
	{"k": "gap", "r": Rect2i(59, 102, 8, 1)},
	{"k": "ladder", "r": Rect2i(20, 102, 3, 1)},
	{"k": "door", "r": Rect2i(40, 96, 2, 6)},
	{"k": "door", "r": Rect2i(78, 96, 2, 6)},
	{"k": "door", "r": Rect2i(70, 104, 2, 5)},
	{"k": "gap", "r": Rect2i(70, 121, 2, 4)},
	{"k": "ladder", "r": Rect2i(82, 112, 3, 1)},
	{"k": "gap", "r": Rect2i(100, 112, 3, 1)},
	{"k": "ladder", "r": Rect2i(96, 102, 3, 1)},
	{"k": "ladder", "r": Rect2i(106, 90, 3, 1)},
	{"k": "breach", "r": Rect2i(107, 108, 14, 13)},
]

## パレット（art/src/lib.lua と同じ色）。
const INK1 := Color("#0b0e1a")
const INK2 := Color("#1a1c2c")
const SAND1 := Color("#4a2e24")
const SAND2 := Color("#7a4a32")
const SAND3 := Color("#b47a44")
const SAND4 := Color("#e0b46e")
const SAND5 := Color("#f8e4b0")
const TEAL1 := Color("#0e3a44")
const TEAL2 := Color("#1a6a6e")
const TEAL3 := Color("#2fae8a")
const TEAL4 := Color("#6fd6a0")
const RED1 := Color("#4a1424")
const RED2 := Color("#8a2434")
const RED3 := Color("#d0443a")
const RED4 := Color("#f07a44")
const GOLD1 := Color("#7a5a1a")
const GOLD2 := Color("#c89a2a")
const GOLD3 := Color("#ffd84a")
const GOLD4 := Color("#fff2a0")
const SILVER1 := Color("#2a3040")
const SILVER2 := Color("#4a5468")
const SILVER3 := Color("#7a8698")
const SILVER4 := Color("#b0bac8")
const SILVER5 := Color("#e0e8f0")
const BLUE1 := Color("#2c5e9e")
const BLUE4 := Color("#8fd3f0")
const PINK3 := Color("#e06a9a")
const PURPLE2 := Color("#4a2a80")

## 1度だけ作る（テストで何度も画面を作っても、描き直さない）。
static var _grid := PackedByteArray()
static var _tex := {}

## 光るもの（世界の px）：ランプ・窓の光・宝の光。main が暗さの上に足し算で描く。
var lights: Array[Dictionary] = []
## 上の口から差しこむ光の帯（世界の px の4点）。
var shafts: Array[PackedVector2Array] = []
## 外板の小さな穴（ウツボが顔を出す所、世界の px）。
var holes: Array[Vector2] = []
## いま中にいるぐあい（0〜1。main が動かす）。
var inside_amount := 0.0
var back: Sprite2D
var skin: Sprite2D
var sand: Sprite2D
var clock := 0.0


## 船のマスの左上（世界の px）。
static func origin() -> Vector2:
	return Vector2(Seabed.to_px(LEFT_M), TOP_M * PX)


## 船の全体（世界の px）。
static func bounds() -> Rect2:
	return Rect2(origin(), Vector2(GW * PX, GH * PX))


static func _cells() -> PackedByteArray:
	if _grid.is_empty():
		_grid = _make_grid()
	return _grid


static func _make_grid() -> PackedByteArray:
	var grid := PackedByteArray()
	grid.resize(GW * GH)
	var hull := PackedVector2Array(HULL)
	for gy in GH:
		for gx in GW:
			if Geometry2D.is_point_in_polygon(Vector2(gx + 0.5, TOP_M + gy + 0.5), hull):
				grid[gy * GW + gx] = SOLID
	for room in ROOMS:
		_fill(grid, room.r, ROOM, false)
	for o in OPENINGS:
		_fill(grid, o.r, ROOM, true)
	return grid


static func _fill(grid: PackedByteArray, r: Rect2i, value: int, only_solid: bool) -> void:
	for y in range(r.position.y, r.end.y):
		for x in range(r.position.x, r.end.x):
			var gy := y - TOP_M
			if x < 0 or x >= GW or gy < 0 or gy >= GH:
				continue
			if only_solid and grid[gy * GW + x] == WATER:
				continue
			grid[gy * GW + x] = value


## 世界の px の所のマス（船の外は WATER）。
static func cell_at(p: Vector2) -> int:
	var o := origin()
	var gx := int(floorf((p.x - o.x) / PX))
	var gy := int(floorf((p.y - o.y) / PX))
	if gx < 0 or gy < 0 or gx >= GW or gy >= GH:
		return WATER
	return _cells()[gy * GW + gx]


## 固い所か（ルアーは小さな四角 ±r px で見る）。
static func solid(p: Vector2, r := 2.0) -> bool:
	for c in [Vector2(-r, -r), Vector2(r, -r), Vector2(-r, r), Vector2(r, r)]:
		if cell_at(p + c) == SOLID:
			return true
	return false


## 船の中（部屋か、部屋どうしの通り道）か。
static func inside(p: Vector2) -> bool:
	return cell_at(p) == ROOM


## その所の部屋（世界の px）。部屋の外なら、大きさ 0。
static func room_at(p: Vector2) -> Rect2:
	for room in ROOMS:
		var r := room_px(room.r)
		if r.has_point(p):
			return r
	return Rect2()


static func room_px(r: Rect2i) -> Rect2:
	var o := origin()
	return Rect2(o.x + r.position.x * PX, (r.position.y - TOP_M) * PX + o.y, r.size.x * PX, r.size.y * PX)


static func room_id(p: Vector2) -> String:
	for room in ROOMS:
		if room_px(room.r).has_point(p):
			return room.id
	return ""


## 中かどうかの絵（1 マス 1 ドット。白が中）。暗さのシェーダーが使う。
static func mask_texture() -> ImageTexture:
	if _tex.has("mask"):
		return _tex.mask
	var img := Image.create_empty(GW, GH, false, Image.FORMAT_L8)
	var grid := _cells()
	for gy in GH:
		for gx in GW:
			img.set_pixel(gx, gy, Color.WHITE if grid[gy * GW + gx] == ROOM else Color.BLACK)
	_tex.mask = ImageTexture.create_from_image(img)
	return _tex.mask


func build() -> void:
	z_index = -1
	position = origin()
	if not _tex.has("back"):
		var painter := WreckPainter.new()
		painter.paint(_cells())
		_tex.back = ImageTexture.create_from_image(painter.back)
		_tex.skin = ImageTexture.create_from_image(painter.skin)
		_tex.sand = ImageTexture.create_from_image(painter.sand)
		_tex.lights = painter.lights
		_tex.holes = painter.holes
	back = _sprite(_tex.back)
	skin = _sprite(_tex.skin)
	sand = _sprite(_tex.sand)
	for l in _tex.lights:
		var copy: Dictionary = l.duplicate()
		copy.p = position + Vector2(l.p)
		lights.append(copy)
	for h in _tex.holes:
		holes.append(position + Vector2(h))
	# 上の口（ハッチ・くずれた甲板）から、ななめに差しこむ光。
	for o in OPENINGS:
		if o.k in ["hatch", "breach"] and o.r.size.y == 1:
			var top := position + Vector2(o.r.position.x * PX, (o.r.position.y - TOP_M) * PX)
			var w := float(o.r.size.x * PX)
			var depth := 26.0 * PX
			shafts.append(PackedVector2Array([top, top + Vector2(w, 0), top + Vector2(w + 60, depth), top + Vector2(40, depth)]))
	_tex.mask = mask_texture()


func _sprite(texture: Texture2D) -> Sprite2D:
	var s := Sprite2D.new()
	s.texture = texture
	s.centered = false
	add_child(s)
	return s


## inside（0〜1）に合わせて、外板をすかす。
func set_inside(amount: float) -> void:
	inside_amount = amount
	skin.modulate.a = lerpf(1.0, 0.1, amount)


func _process(dt: float) -> void:
	clock += dt
