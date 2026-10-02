extends SceneTree
## ディープラインのテスト（画面は使わない）。
##   godot --headless --path games/deep-line --script res://tests/run_tests.gd
## 失敗があれば、終わりのコードが 1 になる。

var failures := 0
var checks := 0


func _initialize() -> void:
	# 自動で読み込まれる Game（autoload）が用意できるまで、1フレーム待つ。
	await process_frame
	var game: Node = root.get_node("Game")
	game.reset()
	_data(game)
	_spawner(game)
	_reel()
	_economy(game)
	_sprites(game)
	await _play(game)
	print("%d checks, %d failed" % [checks, failures])
	quit(1 if failures > 0 else 0)


func ok(condition: bool, what: String) -> void:
	checks += 1
	if not condition:
		failures += 1
		printerr("FAIL: " + what)


func _data(game: Node) -> void:
	var ids := {}
	for entry in game.fish:
		ok(not ids.has(entry.id), "魚の id がかぶらない: " + entry.id)
		ids[entry.id] = true
		for lang in ["ja", "en", "ru"]:
			ok(entry.name.get(lang, "") != "", "名前が3つの言語にある: %s %s" % [entry.id, lang])
			ok(entry.dex.get(lang, "") != "", "図鑑の文が3つの言語にある: %s %s" % [entry.id, lang])
		ok(entry.depth[0] < entry.depth[1], "深さの幅が正しい: " + entry.id)
		ok(entry.length_cm[0] <= entry.length_cm[1], "大きさの幅が正しい: " + entry.id)
		var zone: Dictionary = game.zone_at(entry.depth[0])
		ok(zone.id == entry.zone or entry.depth[0] == zone.from, "ゾーンと深さが合う: " + entry.id)
	for key in game.texts:
		for lang in ["ja", "en", "ru"]:
			ok(game.texts[key].get(lang, "") != "", "画面の言葉が3つの言語にある: %s %s" % [key, lang])
	# MVP：浅瀬〜中層に、魚が10種類。
	var count := 0
	for entry in game.fish:
		if entry.kind == "fish":
			count += 1
	ok(count == 10, "魚は10種類")


func _spawner(game: Node) -> void:
	var random := RandomNumberGenerator.new()
	random.seed = 7
	# 浅瀬の昼には、いつも何か出る。夜はクマノミは出ない。
	ok(not Spawner.candidates(game.fish, 10.0, "day").is_empty(), "浅瀬の昼に出る魚がある")
	var night_ids := Spawner.candidates(game.fish, 10.0, "night").map(func(e): return e.id)
	ok(not ("clownfish" in night_ids), "クマノミは夜に出ない")
	ok("rockfish" in Spawner.candidates(game.fish, 30.0, "night").map(func(e): return e.id), "メバルは夜に出る")
	# マグロは中層の深いところだけ。
	ok(not ("tuna" in Spawner.candidates(game.fish, 60.0, "day").map(func(e): return e.id)), "60m にマグロはいない")
	ok("tuna" in Spawner.candidates(game.fish, 150.0, "day").map(func(e): return e.id), "150m にマグロがいる")
	# 重みどおりに選ばれる（アジはクマノミより、ずっと多い）。
	var picks := {}
	for i in 4000:
		var id: String = Spawner.pick(game.fish, 10.0, "day", random).id
		picks[id] = picks.get(id, 0) + 1
	ok(picks.get("horse-mackerel", 0) > picks.get("clownfish", 0) * 2, "よく出る魚と、まれな魚")
	# 大きさは幅の中。
	for i in 200:
		var size := Spawner.length_of(game.fish_by_id["tuna"], random)
		ok(size >= 120 and size <= 220, "マグロの大きさは幅の中")
		if size < 120 or size > 220:
			break


func _fight(fish: Dictionary, depth: float, gear: Dictionary, policy: Callable) -> ReelModel.Result:
	var random := RandomNumberGenerator.new()
	random.seed = 3
	var model := ReelModel.new(fish, depth, gear, random)
	var t := 0.0
	while model.result == ReelModel.Result.PLAYING and t < 240.0:
		model.step(1.0 / 60.0, policy.call(model))
		t += 1.0 / 60.0
	return model.result


func _reel() -> void:
	var goby := {"pull": 0.25, "stamina": 2.0, "pattern": "steady"}
	var tuna := {"pull": 0.95, "stamina": 10.0, "pattern": "dive"}
	var gear := {"reel": 70.0, "rod": 1.0, "line": 1.0}
	var always := func(_m): return true
	var never := func(_m): return false
	# 張りを見ながら巻く（赤くなったらゆるめ、たるんだら巻く）。
	var careful := func(m: ReelModel): return m.tension < 0.85
	ok(_fight(goby, 20.0, gear, always) == ReelModel.Result.CAUGHT, "小さな魚は、巻きつづけても釣れる")
	ok(_fight(goby, 20.0, gear, never) == ReelModel.Result.ESCAPED, "巻かないと、たるんで逃げる")
	ok(_fight(tuna, 150.0, {"reel": 230.0, "rod": 1.0, "line": 1.0}, always) == ReelModel.Result.BROKE, "マグロを力まかせに巻くと、糸が切れる")
	ok(_fight(tuna, 150.0, {"reel": 230.0, "rod": 1.8, "line": 2.2}, careful) == ReelModel.Result.CAUGHT, "いい道具で、張りを見ながら巻けばマグロも釣れる")
	# 糸が出きる：とどく長さより深く引かれたら終わり。
	ok(_fight(tuna, 60.0, {"reel": 62.0, "rod": 1.8, "line": 2.2}, never) != ReelModel.Result.CAUGHT, "巻かなければマグロは釣れない")


func _economy(game: Node) -> void:
	game.reset()
	ok(game.next_price("reel") == 80, "リールの次の値段")
	ok(not game.buy("reel"), "コインが足りなければ買えない")
	game.coins = 100
	ok(game.buy("reel"), "コインがあれば買える")
	ok(game.coins == 20 and game.stat("reel") == 80.0, "買うと、コインが減って深く行ける")
	ok(game.record_catch("goby", 16), "初めての魚は図鑑に入る")
	ok(not game.record_catch("goby", 9), "2匹目は新しくない")
	ok(game.dex.goby.count == 2 and game.dex.goby.best_cm == 16, "図鑑に数といちばん大きいもの")
	ok(game.sell_price("goby", 16) > game.sell_price("goby", 8), "大きいほど高く売れる")
	ok(game.sell_price("metal", 9) == 0, "金属片は売らない")
	game.reset()


func _sprites(game: Node) -> void:
	for entry in game.fish:
		var frames := Sheet.frames(entry.id)
		var anims := frames.get_animation_names()
		if entry.kind == "fish":
			for anim in ["swim", "bite", "struggle"]:
				ok(anim in anims, "%s に %s のアニメーション" % [entry.id, anim])
			var width: float = Sheet.size_of(entry.id).x
			var want: int = {"small": 16, "medium": 32, "large": 64}[entry.size]
			ok(width == want, "%s の絵の大きさは %d" % [entry.id, want])
		else:
			ok(frames.get_frame_count(anims[0]) > 0, entry.id + " の絵がある")
	for name in ["lure", "jellyfish", "boat", "angler", "seaweed", "rock", "cloud", "gull", "coin"]:
		ok(Sheet.frames(name).get_animation_names().size() > 0, name + " の絵がある")


## 本物の画面（main.tscn）で、食いつき → 掛ける → 引き上げる → 図鑑、をひと通り進める。
func _play(game: Node) -> void:
	game.reset()
	var main: Node = load("res://scenes/main.tscn").instantiate()
	root.add_child(main)
	await process_frame
	main._start_dive(Vector2(240, 12 * 8))
	# ルアーのすぐ横に、ハゼを1匹置く。寄ってきて食いつくはず。
	var goby: Dictionary = game.fish_by_id["goby"]
	main._spawn_fish(goby, main.lure_pos + Vector2(20, 0))
	var frames := 0
	while main.state != main.State.HOOK and frames < 600:
		main._process(1.0 / 60.0)
		frames += 1
	ok(main.state == main.State.HOOK, "魚が寄ってきて食いつく")
	main._on_action(true)
	ok(main.state == main.State.REEL, "押すと針にかかり、やりとりになる")
	main.reel_held = true
	frames = 0
	while main.state == main.State.REEL and frames < 1800:
		main._process(1.0 / 60.0)
		frames += 1
	main.reel_held = false
	ok(main.state == main.State.RESULT, "巻きつづけると釣れる")
	ok(game.dex.has("goby"), "釣れた魚が図鑑に入る")
	ok(game.coins > 0, "釣れた魚を売ってコインが入る")
	main.queue_free()
	game.reset()
