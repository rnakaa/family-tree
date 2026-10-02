class_name Sheet
## Aseprite が書き出したスプライトシート（PNG と JSON）から、アニメーション（SpriteFrames）を作る。
## タグ（swim・bite など）が、そのままアニメーションの名前になる。

static var _cache := {}


static func frames(name: String) -> SpriteFrames:
	if _cache.has(name):
		return _cache[name]
	var texture: Texture2D = load("res://assets/sprites/%s.png" % name)
	var file := FileAccess.open("res://assets/sprites/%s.json" % name, FileAccess.READ)
	var data: Dictionary = JSON.parse_string(file.get_as_text())
	var cells: Array = []
	for frame in data.frames:
		var rect: Dictionary = frame.frame
		var atlas := AtlasTexture.new()
		atlas.atlas = texture
		atlas.region = Rect2(rect.x, rect.y, rect.w, rect.h)
		cells.append({"texture": atlas, "ms": float(frame.duration)})
	var result := SpriteFrames.new()
	result.remove_animation("default")
	var tags: Array = data.meta.get("frameTags", [])
	if tags.is_empty():
		tags = [{"name": "default", "from": 0, "to": cells.size() - 1}]
	for tag in tags:
		result.add_animation(tag.name)
		result.set_animation_speed(tag.name, 1000.0)
		result.set_animation_loop(tag.name, true)
		for i in range(int(tag.from), int(tag.to) + 1):
			# 速さを 1000 fps にして、1コマの長さ（ミリ秒）をそのまま duration にする。
			result.add_frame(tag.name, cells[i].texture, cells[i].ms)
	_cache[name] = result
	return result


## 1コマ目の絵（図鑑の絵などに使う）。
static func still(name: String, animation := "") -> Texture2D:
	var sprite_frames := frames(name)
	var anim := animation if animation != "" else String(sprite_frames.get_animation_names()[0])
	return sprite_frames.get_frame_texture(anim, 0)


## 魚の大きさの段（小・中・大）ごとの絵の大きさ。
static func size_of(name: String) -> Vector2:
	return still(name).get_size()
