class_name SubLink
extends Node
## 潜水艇モードの通信。ゲームはひろばの部屋の画面（iframe の親）とだけ話し、ひろばのサーバーとは親が話す。
## - 親 → ここ：{deepline: "init", json}（自分と2人）・{deepline: "state", json}（10分の1秒ごと）
## - ここ → 親：{deepline: "ready"}・{deepline: "act", action}
## Web でないとき（開発用）は、記録しておいた状態（--replay=ファイル）を順に流す。

signal joined(self_id: String, players: Array)
signal state(data: Dictionary)

var _callback: JavaScriptObject
var _replay: Array = []
var _replay_t := 0.0
var _replay_i := 0


func _ready() -> void:
	if OS.has_feature("web"):
		_callback = JavaScriptBridge.create_callback(_on_message)
		var window := JavaScriptBridge.get_interface("window")
		window.addEventListener("message", _callback)
		_post({"deepline": "ready"})
	else:
		set_process(false)


## 開発用：記録した状態を流す（[{t, state}] の JSON）。
func play_replay(path: String, self_id: String) -> void:
	var file := FileAccess.open(path, FileAccess.READ)
	if file == null:
		push_error("読めません: " + path)
		return
	var data: Variant = JSON.parse_string(file.get_as_text())
	if not data is Dictionary:
		return
	_replay = data.frames
	joined.emit(self_id if self_id != "" else String(data.players[0].id), data.players)
	set_process(true)


func _process(dt: float) -> void:
	_replay_t += dt
	while _replay_i < _replay.size() and float(_replay[_replay_i].t) <= _replay_t:
		state.emit(_replay[_replay_i].state)
		_replay_i += 1


func _on_message(args: Array) -> void:
	var event: JavaScriptObject = args[0]
	var data: JavaScriptObject = event.data
	if data == null:
		return
	var kind: Variant = data.deepline
	if not kind is String:
		return
	var parsed: Variant = JSON.parse_string(String(data.json)) if data.json is String else null
	if not parsed is Dictionary:
		return
	if kind == "init":
		joined.emit(String(parsed.self), parsed.players)
	elif kind == "state":
		state.emit(parsed)


## 操作を送る（steer・net）。
func act(action: Dictionary) -> void:
	_post({"deepline": "act", "action": action})


func _post(message: Dictionary) -> void:
	if not OS.has_feature("web"):
		return
	JavaScriptBridge.eval("window.parent.postMessage(%s, window.location.origin)" % JSON.stringify(message))
