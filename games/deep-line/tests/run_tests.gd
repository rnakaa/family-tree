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
	# テストでは記録を書かない（遊んでいる人の記録をこわさない）。
	game.no_save = true
	game.reset()
	_data(game)
	_spawner(game)
	_reel()
	_economy(game)
	_world(game)
	_conditions(game)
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
	# 魚と生きものは40種類くらい、ほかに拾うものがいくつか。
	var count := 0
	for entry in game.fish:
		if entry.kind in ["fish", "creature"]:
			count += 1
	ok(count >= 40, "魚と生きものは40種類以上（いま %d）" % count)
	for entry in game.fish:
		# 出る場所はあって、図鑑のページ（home）はその1つ。
		ok(not entry.areas.is_empty(), "出る場所がある: " + entry.id)
		ok(entry.home in entry.areas, "図鑑のページは出る場所の1つ: " + entry.id)
		for id in entry.areas:
			ok(game.area_by_id.has(id), "場所がある: %s %s" % [entry.id, id])
		# どこかの場所で、その深さまで海の底がある（かならず釣れる）。
		var deepest := 0.0
		for id in entry.areas:
			deepest = maxf(deepest, float(game.area_by_id[id].floor))
		ok(float(entry.depth[0]) < deepest, "出る深さに、海の底がとどいている: " + entry.id)
		# 条件があれば、説明の文が作れる。
		if entry.has("cond"):
			ok(game.cond_text(entry) != "", "条件の説明がある: " + entry.id)
			for key in entry.cond:
				ok(key in ["season", "moon", "time", "dex_min"], "条件の名前が正しい: %s %s" % [entry.id, key])
		# 大きなもの（huge）は、深い所（600 m より下）だけで、とてもまれ。
		if entry.size == "huge":
			ok(float(entry.depth[0]) >= 600.0, "大きなものは深海だけ: " + entry.id)
			ok(float(entry.weight) <= 0.1, "大きなものは、めったに出ない: " + entry.id)
	for area in game.areas:
		for lang in ["ja", "en", "ru"]:
			ok(area.name.get(lang, "") != "" and area.short.get(lang, "") != "" and area.lead.get(lang, "") != "", "場所の言葉が3つの言語にある: %s %s" % [area.id, lang])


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


func _fight(fish: Dictionary, depth: float, gear: Dictionary, policy: Callable, strikes := 1) -> ReelModel.Result:
	var random := RandomNumberGenerator.new()
	random.seed = 3
	var model := ReelModel.new(fish, depth, gear, random)
	var t := 0.0
	var wait := 0.0
	while model.result == ReelModel.Result.PLAYING and t < 240.0:
		model.step(1.0 / 60.0, policy.call(model))
		t += 1.0 / 60.0
		# 合わせ：ふんばられて止まったら、少し待って合わせる（strikes が 1 なら当たり、0 なら外す）。
		wait += 1.0 / 60.0
		if model.hits_left > 0 and wait > 2.0 and model.distance <= model.hold_distance() + 0.5:
			wait = 0.0
			model.strike(strikes)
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
	# シロナガスクジラ：いちばんいい道具で、張りを見ながらなら釣れる。ふつうの道具では切れる。
	var whale: Dictionary = root.get_node("Game").fish_by_id["blue-whale"]
	var best := {"reel": 2030.0, "rod": 3.2, "line": 4.2}
	ok(_fight(whale, 1800.0, best, careful) == ReelModel.Result.CAUGHT, "いい道具なら、シロナガスクジラも釣れる")
	ok(_fight(whale, 1800.0, {"reel": 2030.0, "rod": 1.8, "line": 2.2}, careful) != ReelModel.Result.CAUGHT, "ふつうの道具では、シロナガスクジラは上がらない")
	# 合わせ：小さな魚は1回、シロナガスクジラは8回。難しい魚ほど当たりが細く、ロッドがいいほど太い。
	ok(ReelModel.hits_for(goby) == 1, "ハゼは1回合わせる")
	ok(ReelModel.hits_for(whale) == 8, "シロナガスクジラは8回合わせる")
	ok(ReelModel.hits_for(tuna) >= 2 and ReelModel.hits_for(tuna) <= 4, "マグロは2〜4回")
	var easy := ReelModel.new(goby, 20.0, gear)
	var hard := ReelModel.new(whale, 1800.0, best)
	ok(easy.ring_arc() > hard.ring_arc(), "難しい魚ほど、当たりが細い")
	ok(easy.ring_speed() < hard.ring_speed(), "難しい魚ほど、針が速い")
	ok(ReelModel.new(tuna, 150.0, {"rod": 1.8}).ring_arc() > ReelModel.new(tuna, 150.0, {"rod": 1.0}).ring_arc(), "ロッドがいいほど、当たりが太い")
	# 合わせを外しつづけると、マグロは寄ってこない。
	ok(_fight(tuna, 150.0, {"reel": 230.0, "rod": 1.8, "line": 2.2}, careful, 0) != ReelModel.Result.CAUGHT, "合わせなければ、マグロは上がらない")
	# 合わせると、ぐっと近づき、残りの回数が減る。
	var m := ReelModel.new(tuna, 150.0, {"reel": 230.0, "rod": 1.8, "line": 2.2})
	var before := m.distance
	m.strike(2)
	ok(m.distance < before - 20.0 and m.hits_left == m.hits_needed - 1, "合わせると、ぐっと引き上げる")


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
		if entry.kind in ["fish", "creature"]:
			for anim in ["swim", "bite", "struggle"]:
				ok(anim in anims, "%s に %s のアニメーション" % [entry.id, anim])
			var width: float = Sheet.size_of(entry.id).x
			var want: int = {"small": 16, "medium": 32, "large": 64, "huge": 128}[entry.size]
			ok(width == want, "%s の絵の大きさは %d" % [entry.id, want])
		else:
			ok(frames.get_frame_count(anims[0]) > 0, entry.id + " の絵がある")
	for name in ["lure", "jellyfish", "boat", "angler", "seaweed", "rock", "cloud", "gull", "coin", "coral-branch", "coral-fan", "coral-brain", "anemone", "kelp", "starfish", "wreck", "vent", "bones", "glow-plant"]:
		ok(Sheet.frames(name).get_animation_names().size() > 0, name + " の絵がある")


func _world(game: Node) -> void:
	game.reset()
	# 船のまわりは港の海。西に海藻の森と海底火山、東にサンゴ礁・沈没船・大海溝。
	ok(game.area_at(0.0).id == "harbor", "船のまわりは港の海")
	ok(game.area_at(-100.0).id == "kelp" and game.area_at(-300.0).id == "volcano", "西は海藻の森と海底火山")
	ok(game.area_at(100.0).id == "reef" and game.area_at(300.0).id == "wreck" and game.area_at(500.0).id == "trench", "東はサンゴ礁・沈没船・大海溝")
	ok(game.floor_at(500.0) > 1900.0, "大海溝は 2000 m ちかく深い")
	ok(game.floor_at(game.world_ends().x) == 0.0, "西の端は岩山")
	# 海図：はじめは港・海藻の森・サンゴ礁。Lv.2 で沈没船の海と海底火山、Lv.3 で大海溝。
	var open := func() -> Array: return game.areas.filter(func(a): return game.area_open(a)).map(func(a): return a.id)
	ok(open.call() == ["kelp", "harbor", "reef"], "はじめに船で行けるのは、港・海藻の森・サンゴ礁")
	game.levels.chart = 1
	ok("wreck" in open.call() and "volcano" in open.call() and not ("trench" in open.call()), "海図 Lv.2 で沈没船の海と海底火山")
	game.levels.chart = 2
	ok(open.call().size() == game.areas.size(), "海図 Lv.3 で、どこへでも")
	ok(game.spot_of(game.area_by_id.harbor) == 0.0, "港では船は 0 m に止まる")
	for area in game.areas:
		var sp: float = game.spot_of(area)
		ok(sp >= float(area.from) and sp <= float(area.to) and game.area_at(sp) == area, "船を止める所は、その場所の中: " + area.id)
	game.reset()


func _ids(game: Node, depth: float, time: String, ctx: Dictionary) -> Array:
	return Spawner.candidates(game.fish, depth, time, ctx).map(func(e): return e.id)


func _conditions(game: Node) -> void:
	var base := {"area": "reef", "season": "autumn", "moon": "waxing", "dex": 0}
	ok("clownfish" in _ids(game, 10.0, "day", base), "サンゴ礁にクマノミ")
	var harbor := base.duplicate()
	harbor.area = "harbor"
	ok(not ("clownfish" in _ids(game, 10.0, "day", harbor)), "港にクマノミはいない")
	ok("sanma" in _ids(game, 10.0, "day", harbor), "秋の港にサンマ")
	harbor.season = "spring"
	ok(not ("sanma" in _ids(game, 10.0, "day", harbor)), "春にサンマはいない")
	var trench := {"area": "trench", "season": "winter", "moon": "full", "dex": 0}
	ok("oarfish" in _ids(game, 800.0, "night", trench), "満月の夜にリュウグウノツカイ")
	ok(not ("oarfish" in _ids(game, 800.0, "day", trench)), "昼にリュウグウノツカイはいない")
	trench.moon = "waning"
	ok(not ("oarfish" in _ids(game, 800.0, "night", trench)), "満月でなければリュウグウノツカイはいない")
	ok(not ("whale-shark" in _ids(game, 900.0, "day", trench)), "冬にジンベエザメはいない")
	trench.season = "summer"
	ok("whale-shark" in _ids(game, 900.0, "day", trench), "夏にジンベエザメ")
	ok("blue-whale" in _ids(game, 1800.0, "day", trench), "大海溝の底にシロナガスクジラ")
	var volcano := {"area": "volcano", "season": "summer", "moon": "new", "dex": 5}
	ok(not ("coelacanth" in _ids(game, 300.0, "day", volcano)), "図鑑が少ないとシーラカンスは出ない")
	volcano.dex = 20
	ok("coelacanth" in _ids(game, 300.0, "day", volcano), "図鑑に20種類でシーラカンス")
	# 大物はめったに出ない：大海溝の 1800 m で、シロナガスクジラは 2% もない。
	var random := RandomNumberGenerator.new()
	random.seed = 5
	var whales := 0
	for i in 5000:
		if Spawner.pick(game.fish, 1800.0, "day", random, trench).get("id", "") == "blue-whale":
			whales += 1
	ok(whales < 100, "シロナガスクジラは、めったに出ない（5000回で %d）" % whales)
	# 条件の文。
	var text: String = game.cond_text(game.fish_by_id["oarfish"])
	ok(text.contains(game.t("cond_moon_full")), "リュウグウノツカイの条件に満月")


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
	var rings := 0
	while main.state == main.State.REEL and frames < 1800:
		main._process(1.0 / 60.0)
		frames += 1
		# 合わせの輪が出たら、針を当たりの真ん中に合わせて押す。
		if main.ring_active:
			rings += 1
			main.ring_angle = main.ring_from + main.ring_size / 2.0
			main._ring_press()
	main.reel_held = false
	ok(rings >= 1, "引き上げのとちゅうで、合わせの輪が出る")
	# 釣り上げると、魚が水面から飛び出してから（LAND）、結果になる。
	ok(main.state in [main.State.LAND, main.State.RESULT], "釣り上げると、魚が飛び出す")
	frames = 0
	while main.state != main.State.RESULT and frames < 600:
		main._process(1.0 / 60.0)
		frames += 1
	ok(main.state == main.State.RESULT, "巻きつづけると釣れる")
	ok(game.dex.has("goby"), "釣れた魚が図鑑に入る")
	ok(game.coins > 0, "釣れた魚を売ってコインが入る")
	# 海の中では、船のいる場所（港）の外へは行けない。
	main._back_to_surface()
	main._start_dive(Vector2(150.0 + 40.0 * 8.0, 20.0 * 8.0))
	Input.action_press("steer_right")
	for i in 240:
		main._process(1.0 / 60.0)
	Input.action_release("steer_right")
	var stopped: float = (main.lure_pos.x - 150.0) / 8.0
	ok(stopped <= 50.0, "港の海の外へは、泳いで行けない（%.1f m）" % stopped)
	ok(main.lure_pos.y <= game.floor_at(stopped) * 8.0, "ルアーは海の底より下に行かない")
	# 海の底でも、左右にすべって動ける（砂ぼこりが上がる）。
	main._back_to_surface()
	game.levels.reel = 2
	var floor_m: float = game.floor_at(10.0)
	main._start_dive(Vector2(150.0 + 10.0 * 8.0, floor_m * 8.0 + 50.0))
	main._process(1.0 / 60.0)
	var x0: float = main.lure_pos.x
	Input.action_press("steer_right")
	for i in 60:
		main._process(1.0 / 60.0)
	Input.action_release("steer_right")
	var slid: float = (main.lure_pos.x - 150.0) / 8.0
	ok(main.lure_pos.x > x0 + 40.0, "海の底でも左右に動ける")
	ok(absf(main.lure_pos.y - (game.floor_at(slid) * 8.0 - 3.0)) < 2.0, "底にそってすべる")
	ok(not main.dust.is_empty(), "底をすべると、砂ぼこりが上がる")
	game.levels.reel = 0
	# 船で行く：海図がない所へは行けず、ある所へは船が走って着く。
	main._back_to_surface()
	main._sail_to("wreck")
	ok(main.state == main.State.SURFACE and main.spot.id == "harbor", "海図がないと沈没船の海へは行けない")
	main._sail_to("reef")
	ok(main.state == main.State.SAIL, "サンゴ礁へ船を出す")
	frames = 0
	while main.state == main.State.SAIL and frames < 1200:
		main._process(1.0 / 60.0)
		frames += 1
	ok(main.state == main.State.SURFACE and main.spot.id == "reef", "サンゴ礁に着いた")
	ok(game.seen_areas.has("reef"), "着いた場所を覚える")
	main.queue_free()
	game.reset()
