class_name VoxelView
extends Control
## ドット絵を、ふくらみのある立体（ボクセル）にして、光を当てて回して見せる（結果と図鑑）。
## 1ドットを1つの箱にし、絵のふちから遠いドットほど厚くする（魚の胴がふっくらする）。
## 3D は自分だけの世界の SubViewport に、画面の実際の解像度で描く（ドット絵の上の、なめらかな 3D）。

var _viewport: SubViewport
var _pivot: Node3D
var _view: TextureRect
var _time := 0.0
var _spin := 0.0
var _swing := 0.55
var _id := ""


func _init() -> void:
	mouse_filter = Control.MOUSE_FILTER_IGNORE


## id の絵を立体にする。silhouette なら真っ黒（図鑑のまだ見ていない魚）。intro なら、まわりながら出てくる。
func setup(id: String, silhouette := false, intro := true) -> void:
	_id = id
	for child in get_children():
		child.queue_free()
	_viewport = SubViewport.new()
	_viewport.own_world_3d = true
	_viewport.transparent_bg = true
	_viewport.msaa_3d = Viewport.MSAA_2X
	_viewport.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	add_child(_viewport)
	_view = TextureRect.new()
	_view.texture = _viewport.get_texture()
	_view.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	_view.stretch_mode = TextureRect.STRETCH_SCALE
	_view.texture_filter = CanvasItem.TEXTURE_FILTER_LINEAR
	_view.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_view.set_anchors_preset(Control.PRESET_FULL_RECT)
	add_child(_view)
	resized.connect(_fit)

	var env := Environment.new()
	env.background_mode = Environment.BG_CLEAR_COLOR
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color("#5a78c0")
	env.ambient_light_energy = 0.9
	var world_env := WorldEnvironment.new()
	world_env.environment = env
	_viewport.add_child(world_env)

	var key := DirectionalLight3D.new()
	key.rotation_degrees = Vector3(-38, -28, 0)
	key.light_energy = 1.7
	key.light_color = Color("#fff4dc")
	_viewport.add_child(key)
	var rim := DirectionalLight3D.new()
	rim.rotation_degrees = Vector3(20, 150, 0)
	rim.light_energy = 0.9
	rim.light_color = Color("#7fd8ff")
	_viewport.add_child(rim)

	_pivot = Node3D.new()
	_viewport.add_child(_pivot)
	var size := _build(Sheet.still(id).get_image(), silhouette)

	# 絵が窓の横の8割、たての7割におさまる遠さに、カメラを置く。
	var camera := Camera3D.new()
	camera.fov = 28.0
	var aspect := maxf(0.5, self.size.x / maxf(1.0, self.size.y))
	var half := maxf(size.x * 0.5 / 0.9 / aspect, size.y * 0.5 / 0.8)
	camera.position = Vector3(0, 0, half / tan(deg_to_rad(14.0)) + 4.0)
	_viewport.add_child(camera)
	_spin = TAU * 2.0 if intro else 0.0
	_fit()


func _fit() -> void:
	if _viewport == null:
		return
	# 画面が何倍に拡大されているか（480×270 が窓いっぱいになる倍率）。
	var scale := clampf(floorf(get_tree().root.size.y / 270.0), 1.0, 4.0) if is_inside_tree() else 2.0
	_viewport.size = Vector2i(maxi(1, int(size.x * scale)), maxi(1, int(size.y * scale)))


func _ready() -> void:
	_fit()


func _process(dt: float) -> void:
	if _pivot == null:
		return
	_time += dt
	_spin = lerpf(_spin, 0.0, minf(1.0, dt * 2.6))
	_pivot.rotation.y = sin(_time * 0.7) * _swing + _spin
	_pivot.rotation.x = sin(_time * 0.9) * 0.08
	_pivot.position.y = sin(_time * 1.6) * 0.6


## 絵の1ドットずつを箱にする。もどり値は立体の大きさ（ドット）。
func _build(image: Image, silhouette: bool) -> Vector2:
	if image.is_compressed():
		image.decompress()
	var w := image.get_width()
	var h := image.get_height()
	var solid := []
	solid.resize(w * h)
	for y in h:
		for x in w:
			solid[y * w + x] = image.get_pixel(x, y).a > 0.3
	# ふちからの近さ（4方向に何ドットで透明に出るか、の最小。最大 6）。
	var dist := []
	dist.resize(w * h)
	dist.fill(0)
	for y in h:
		for x in w:
			if not solid[y * w + x]:
				continue
			var d := 6
			for r in range(1, 7):
				var hit := false
				for o in [Vector2i(r, 0), Vector2i(-r, 0), Vector2i(0, r), Vector2i(0, -r)]:
					var q: Vector2i = Vector2i(x, y) + o
					if q.x < 0 or q.y < 0 or q.x >= w or q.y >= h or not solid[q.y * w + q.x]:
						hit = true
						break
				if hit:
					d = r
					break
			dist[y * w + x] = d
	var cells: Array[Vector3i] = []
	for y in h:
		for x in w:
			if solid[y * w + x]:
				cells.append(Vector3i(x, y, dist[y * w + x]))
	var multimesh := MultiMesh.new()
	multimesh.transform_format = MultiMesh.TRANSFORM_3D
	multimesh.use_colors = true
	var box := BoxMesh.new()
	box.size = Vector3.ONE
	var material := StandardMaterial3D.new()
	material.vertex_color_use_as_albedo = true
	material.roughness = 0.42
	material.metallic_specular = 0.7
	box.material = material
	multimesh.mesh = box
	multimesh.instance_count = cells.size()
	var depth_scale := clampf(float(h) / 16.0, 0.6, 1.4)
	for i in cells.size():
		var c := cells[i]
		var thick := clampf(0.6 + float(c.z - 1) * 0.9, 0.8, 5.0) * depth_scale
		var basis := Basis().scaled(Vector3(1.0, 1.0, thick * 2.0))
		var origin := Vector3(float(c.x) - w / 2.0 + 0.5, h / 2.0 - float(c.y) - 0.5, 0.0)
		multimesh.set_instance_transform(i, Transform3D(basis, origin))
		var color := image.get_pixel(c.x, c.y)
		if silhouette:
			color = Color("#0b1024")
		multimesh.set_instance_color(i, Color(color, 1.0))
	var instance := MultiMeshInstance3D.new()
	instance.multimesh = multimesh
	_pivot.add_child(instance)
	return Vector2(w, h)
