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
	await _deep_sea(game)
	await _subdive(game)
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
				ok(key in ["season", "moon", "time", "dex_min", "spot"], "条件の名前が正しい: %s %s" % [entry.id, key])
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
	# 潜水艇の強化も、同じコインで買う（酸素タンクで、もぐれる時間がのびる）。
	ok(game.stat("sub_tank") == 60.0 and game.stat("sub_hull") == 100.0, "潜水艇ははじめ、酸素60秒・船体100")
	game.coins = 100
	ok(game.buy("sub_tank") and game.stat("sub_tank") == 90.0 and game.coins == 0, "酸素タンクを買うと90秒")
	for kind in game.upgrades:
		ok(game.levels.has(kind), "道具の段階を記録する: " + kind)
		ok(game.upgrades[kind].levels.size() == game.upgrades[kind].prices.size(), "段階と値段の数が合う: " + kind)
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


## 潜水艇モードの画面：届いた状態から、潜水艇・魚・じゃまものを作り、出来事で演出し、終わるとスコアを出す。
func _subdive(game: Node) -> void:
	var scene: Node = load("res://scenes/subdive.tscn").instantiate()
	root.add_child(scene)
	await process_frame
	scene._on_joined("a", [{"id": "a", "name": "A"}, {"id": "b", "name": "B"}])
	var sub := func(id: String, x: float, hull: int) -> Dictionary:
		return {"id": id, "name": id, "x": x, "y": 30.0, "vx": 0.0, "vy": 0.0, "face": 1, "hull": hull, "hullMax": 130, "inv": false, "cd": 0.0, "deepest": 30, "oxygen": 12.0, "oxygenMax": 90, "emergency": false, "speed": 8, "lv": [1, 0, 1, 0, 0]}
	var state := {
		"status": "playing", "t": 1.0,
		"subs": [sub.call("a", 40.0, 100), sub.call("b", 50.0, 100)],
		"fish": [[1, "goby", 45.0, 30.0, 1, 0]],
		"hazards": [[2, "shark", 60.0, 32.0, -1, "windup"], [3, "shock", 30.0, 28.0, 1, "zap"]],
		"nets": [[4, "a", 44.0, 30.0, 1]],
		"items": [[5, "repair", 42.0, 25.0], [6, "ore-gold", 20.0, 70.0]],
		# 岩（左のかべ、はば 30 m）と、その中の洞窟（部屋とトンネル）。
		"rocks": [[7, 0.0, 60.0, 30.0, 60.0, 6.0, 70.0, 14.0, 12.0, 19.0, 72.0, 12.0, 6.0]],
		"events": [{"seq": 1, "k": "catch", "by": ["a"], "species": "goby", "points": 10, "x": 45.0, "y": 30.0}],
		"score": 10, "catches": [{"species": "goby", "by": ["a"], "points": 10}],
		"result": null, "finalScore": null,
	}
	scene._on_state(state)
	for i in 10:
		scene._process(1.0 / 60.0)
	ok(scene.subs.size() == 2 and scene.fish.size() == 1 and scene.hazards.size() == 2 and scene.items.size() == 2, "潜水艇・魚・じゃまもの・ひろうものを作る")
	ok(scene.last_seq == 1, "出来事を受けとる")
	ok(scene.items.size() == 2 and scene.rocks.rocks.size() == 1, "鉱石と岩を受けとる")
	ok(scene.rocks.solid_at(3.0, 100.0) and not scene.rocks.solid_at(12.0, 75.0) and not scene.rocks.solid_at(28.0, 75.0), "岩の当たりと洞窟（サーバーと同じ）")
	ok(scene.rocks.cave_at(Vector2(12.0, 75.0)) == 7 and scene.rocks.cave_at(Vector2(40.0, 75.0)) == -1, "洞窟の中にいるか")
	ok(scene.rocks.rocks[7].has("solid") and scene.rocks.rocks[7].has("cave"), "岩の絵を作る")
	ok(scene.hud.oxygen_bar.visible and is_equal_approx(scene.hud._oxygen_max, 90.0), "右はしに酸素の棒")
	ok(scene.hud.catch_name("shark") == game.t("sub_item_shark") and scene.hud.catch_name("ore-gold") == game.t("sub_item_ore_gold"), "サメと鉱石の名前")
	# 酸素がなくなった：緊急浮上の帯。
	state.subs[0].emergency = true
	state.subs[0].oxygen = 0.0
	state.events = [{"seq": 2, "k": "emergency", "who": "a", "x": 40.0, "y": 30.0}]
	scene._on_state(state)
	scene._process(0.1)
	ok(scene.hud._banner_on and scene.hud.banner.visible, "緊急浮上の帯が出る")
	state.subs[0].emergency = false
	scene._on_state(state)
	ok(not scene.hud._banner_on, "海面に着くと帯が消える")
	var coins_before: int = game.coins
	state.fish = []
	state.status = "over"
	state.result = "returned"
	state.finalScore = 12
	scene._on_state(state)
	ok(scene.fish.is_empty(), "とった魚は消える")
	ok(scene.over_shown, "終わるとスコアの画面")
	ok(game.coins == coins_before + 1, "点の10分の1をコインでもらう")
	scene._on_state(state)
	ok(game.coins == coins_before + 1, "コインは1回だけ")
	scene.queue_free()
	await process_frame


## 本物の画面（main.tscn）で、食いつき → 掛ける → 引き上げる → 図鑑、をひと通り進める。
func _play(game: Node) -> void:
	game.reset()
	var main: Node = load("res://scenes/main.tscn").instantiate()
	root.add_child(main)
	await process_frame
	ok(main.title_screen.visible and main.ui.current == "none", "起動時はタイトルが開き、釣りUIは隠れる")
	main._charge()
	ok(main.state == main.State.SURFACE, "タイトル中は釣りを始めない")
	var tap := InputEventMouseButton.new()
	tap.button_index = MOUSE_BUTTON_LEFT
	tap.pressed = true
	tap.position = Vector2(320, 170)
	main.title_screen.root.gui_input.emit(tap)
	ok(main.title_screen.water_ripples.size() == 1 and main.state == main.State.SURFACE, "タイトルの海を押すと波紋が出て、釣りは始めない")
	main.title_screen._process(1.3)
	ok(main.title_screen.water_ripples.is_empty(), "タイトルの波紋は消え、蓄積しない")

	main.title_screen._show_guide()
	ok(main.title_screen.guide.visible, "タイトルから操作案内を開ける")
	main.title_screen._begin()
	ok(not main.title_screen.departing, "操作案内中は背後の開始ボタンが反応しない")
	main.title_screen._close_guide()
	main.title_screen._begin()
	await create_timer(1.4).timeout
	ok(not main.title_screen.visible and main.ui.current == "surface", "開始するとタイトルが消えて釣りUIが出る")
	main._show_title()
	ok(main.title_screen.visible, "水面からメニューに戻れる")
	main.title_screen._begin()
	await create_timer(1.4).timeout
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
	# 底に落ちている長靴などにふれると、拾って止まるので、このあいだは何も出さない。
	main.spawn_timer = 99.0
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


## 沈没船・海底火山・新しい魚と、潜る速さ（本物の画面で、ルアーを動かして確かめる）。
func _deep_sea(game: Node) -> void:
	game.reset()
	# Wreck と Seabed は Game を使うので、名前で直接は書かず、読みこんで使う。
	var wreck_script: GDScript = load("res://scripts/wreck.gd")
	var seabed_script: GDScript = load("res://scripts/seabed.gd")
	# 新しい魚のデータ：条件 spot は inside（沈没船の中）か vent（熱い水の出口）。
	var count := 0
	for entry in game.fish:
		if entry.kind in ["fish", "creature"]:
			count += 1
		var spot: String = entry.get("cond", {}).get("spot", "")
		if spot != "":
			ok(spot in ["inside", "vent"], "spot の条件は inside か vent: " + entry.id)
			ok(game.t("cond_spot_" + spot) != "cond_spot_" + spot, "spot の条件の言葉: " + entry.id)
	ok(count >= 60, "魚と生きものは60種類以上（いま %d）" % count)
	for id in ["ishidai", "manta", "opah", "cardinalfish", "scaly-foot", "tubeworm", "peridot", "goblin-shark", "spider-crab", "clione"]:
		ok(game.fish_by_id.has(id), "新しい魚がいる: " + id)
	# 図鑑のページ（場所ごと）は、5×3 = 15 までに入る。
	for area in game.areas:
		var n: int = game.fish.filter(func(e): return e.home == area.id).size()
		ok(n <= 15, "図鑑の1ページに入る: %s（%d）" % [area.id, n])
	var wreck := {"area": "wreck", "season": "summer", "moon": "full", "dex": 0, "spot": ""}
	ok(not ("cardinalfish" in _ids(game, 110.0, "day", wreck)), "ネンブツダイは沈没船の外にはいない")
	ok(not ("treasure" in _ids(game, 120.0, "day", wreck)), "宝箱は沈没船の外にはない")
	wreck.spot = "inside"
	ok("cardinalfish" in _ids(game, 110.0, "day", wreck) and "treasure" in _ids(game, 120.0, "day", wreck), "沈没船の中に、ネンブツダイと宝箱")
	var volcano := {"area": "volcano", "season": "summer", "moon": "full", "dex": 0, "spot": ""}
	ok(not ("scaly-foot" in _ids(game, 420.0, "day", volcano)), "スケーリーフットは噴き出し口の近くだけ")
	volcano.spot = "vent"
	ok("scaly-foot" in _ids(game, 420.0, "day", volcano) and "tubeworm" in _ids(game, 420.0, "day", volcano), "噴き出し口の近くに、スケーリーフットとハオリムシ")
	# 海底火山の山：真ん中は高く（火口の池）、はしは 440 m ほど。
	ok(game.floor_at(game.VOLCANO_X) < 360.0 and game.floor_at(game.VOLCANO_X) > 320.0, "火口の底は 320〜360 m（%.0f）" % game.floor_at(game.VOLCANO_X))
	ok(game.floor_at(game.VOLCANO_X - 10.0) < game.floor_at(game.VOLCANO_X), "火口のふちは、火口の底より高い")
	ok(game.floor_at(-415.0 + 30.0) > 400.0, "山のすそは深い")
	# 沈没船：甲板と壁は固く、部屋の中は水。
	var ox: float = seabed_script.to_px(wreck_script.LEFT_M)
	var at := func(x_m: float, y_m: float) -> Vector2: return Vector2(ox + x_m * 8.0, y_m * 8.0)
	ok(wreck_script.solid(at.call(35.0, 90.5)), "沈没船の甲板は固い")
	ok(not wreck_script.solid(at.call(30.0, 96.0)) and wreck_script.inside(at.call(30.0, 96.0)), "調理場の中は水")
	ok(not wreck_script.solid(at.call(46.5, 90.5)), "ハッチは通れる")
	ok(wreck_script.room_id(at.call(80.0, 120.0)) == "vault", "宝の部屋がある")
	ok(not wreck_script.inside(at.call(35.0, 85.0)), "甲板の上は、船の外")
	ok(wreck_script.bounds().size.x >= 176 * 5, "沈没船は、もとの5倍より大きい")

	var main: Node = load("res://scenes/main.tscn").instantiate()
	root.add_child(main)
	await process_frame
	main.title_screen.hide()
	game.levels.chart = 2
	game.levels.reel = game.upgrades.reel.levels.size() - 1
	# 魚の食いつきやクラゲで止まらないように、テストのあいだは何も出さない（_start_dive のあと）。
	var step := func(seconds: float) -> void:
		for i in int(seconds * 60.0):
			main._process(1.0 / 60.0)
	# 潜る速さは、深さによらず同じ。Ctrl といっしょだと速い。
	main._moor(game.area_by_id.trench)
	main._start_dive(Vector2(seabed_script.to_px(515.0), 100.0 * 8.0))
	main.spawn_timer = 99.0
	main.jelly_timer = 99.0
	var shallow: float = main.vertical_speed()
	main.lure_pos.y = 1500.0 * 8.0
	ok(is_equal_approx(main.vertical_speed(), shallow), "沈む速さは、深さで変わらない")
	var y0: float = main.lure_pos.y
	step.call(1.0)
	var slow: float = (main.lure_pos.y - y0) / 8.0
	ok(slow > 5.0 and slow < 12.0, "ふつうに沈む速さ（%.1f m/秒）" % slow)
	Input.action_press("sink")
	Input.action_press("dash")
	y0 = main.lure_pos.y
	step.call(1.0)
	var fast: float = (main.lure_pos.y - y0) / 8.0
	ok(fast > slow * 8.0, "Ctrl と ↓ で、ずっと速く沈む（%.0f m/秒）" % fast)
	Input.action_release("sink")
	Input.action_press("reel_up")
	y0 = main.lure_pos.y
	step.call(1.0)
	ok((y0 - main.lure_pos.y) / 8.0 > 60.0, "Ctrl と ↑ で、速くのぼる")
	Input.action_release("dash")
	y0 = main.lure_pos.y
	step.call(1.0)
	var rise: float = (y0 - main.lure_pos.y) / 8.0
	ok(rise > 10.0 and rise < 25.0, "↑ だけなら、ふつうの速さでのぼる（%.1f m/秒）" % rise)
	Input.action_release("reel_up")
	main.fast_toggle = true
	ok(main.vertical_speed() > 80.0, "指の「速く」を入れると、速く沈む")
	main.fast_toggle = false
	main._back_to_surface()
	# 沈没船：甲板の上に落ちたルアーは、甲板をすりぬけない。
	main._moor(game.area_by_id.wreck)
	main._start_dive(at.call(35.0, 84.0))
	main.spawn_timer = 99.0
	main.jelly_timer = 99.0
	Input.action_press("sink")
	Input.action_press("dash")
	step.call(1.5)
	ok(main.lure_pos.y < 90.0 * 8.0 and main.lure_pos.y > 88.0 * 8.0, "甲板の上で止まる（%.1f m）" % (main.lure_pos.y / 8.0))
	ok(main.on_floor, "甲板の上は、底と同じ")
	main._back_to_surface()
	# ハッチからは、中へ入れる（砲列甲板の床で止まる）。
	main._start_dive(at.call(46.5, 84.0))
	main.spawn_timer = 99.0
	main.jelly_timer = 99.0
	step.call(1.5)
	ok(wreck_script.inside(main.lure_pos), "ハッチから、船の中へ入る")
	ok(main.lure_pos.y < 102.0 * 8.0 and main.lure_pos.y > 100.0 * 8.0, "砲列甲板の床で止まる（%.1f m）" % (main.lure_pos.y / 8.0))
	Input.action_release("sink")
	Input.action_release("dash")
	step.call(0.5)
	ok(main.inside_amount > 0.5, "中に入ると、外板がすける")
	main._back_to_surface()
	# 横の壁：調理場から右へ進んでも、戸口より上では壁で止まる。
	main._start_dive(at.call(30.0, 92.0))
	main.spawn_timer = 99.0
	main.jelly_timer = 99.0
	main.lure_pos = at.call(30.0, 92.0)
	main.stun = 99.0
	Input.action_press("steer_right")
	for i in 120:
		main._move_x(main.lure_pos.x + 3.0)
	Input.action_release("steer_right")
	var wall_x: float = (main.lure_pos.x - ox) / 8.0
	ok(wall_x < 40.0 and wall_x > 37.0, "壁の手前で止まる（%.1f m）" % wall_x)
	# 戸口の高さなら、となりの部屋（砲列甲板）へ行ける。
	main.lure_pos = at.call(30.0, 100.0)
	for i in 120:
		main._move_x(main.lure_pos.x + 3.0)
	ok(wreck_script.room_id(main.lure_pos) == "gundeck", "戸口を通って、となりの部屋へ")
	main.stun = 0.0
	# 船尾の窓から、外から船長室へ入れる。
	main.lure_pos = at.call(-3.0, 85.0)
	for i in 60:
		main._move_x(main.lure_pos.x + 3.0)
	ok(wreck_script.room_id(main.lure_pos) == "cabin", "船尾のこわれた窓から、船長室へ")
	main._back_to_surface()
	# 海底火山：水温が上がり、画面が熱くなる。
	main._moor(game.area_by_id.volcano)
	main._start_dive(Vector2(seabed_script.to_px(game.VOLCANO_X + 3.0), 330.0 * 8.0))
	main.spawn_timer = 99.0
	main.jelly_timer = 99.0
	step.call(2.0)
	ok(main.water_temp > 40.0, "火口の近くは熱い（%.0f℃）" % main.water_temp)
	ok(main.heat > 0.4, "火山の熱で、画面がゆらぐ")
	main.erupt_t = 0.01
	step.call(3.0)
	ok(main.erupt_phase == 2 and not main.embers.is_empty(), "ゴゴゴのあと、噴火する")
	main._back_to_surface()
	main.queue_free()
	await process_frame
	game.reset()
