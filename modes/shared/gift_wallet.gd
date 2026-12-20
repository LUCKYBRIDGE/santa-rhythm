extends RefCounted
## Godot side of the shared gift wallet (contract v1).
## On the web every command goes to window.xmasWallet (IndexedDB) and the reply arrives after commit.
## Elsewhere a small local file keeps the same rules for start, finish, cancel and summary.

const BUNDLE := 10_000
const START_GIFTS := 5_000_000
# Mirrors web/gift-wallet-core.mjs (a wallet test checks both tables against the charts).
const SONG_LIMITS := {"silent": 47, "carol": 69, "wish": 82, "jingle": 125, "angels": 158, "rush": 186}
# Song → [difficulty 1–5, percent its successful notes deliver].
const SONG_LEVELS := {"silent": [1, 100], "carol": [2, 120], "wish": [3, 150], "jingle": [3, 150], "angels": [4, 180], "rush": [5, 220]}
const GRADE_BONUS := {"perfect": 30, "great": 20, "good": 10, "okay": 0, "bad": -10}
const LOCAL_PATH := "user://gift_wallet.cfg"
# 곡에 싣는 양(산타 체육관 10절): 음표 수 × 100·150·200%. Mirrors LOAD_PERCENT in web/santa-gym-core.mjs.
const LOAD_PERCENT := [100, 150, 200]

var web_wallet: JavaScriptObject
var web_window: JavaScriptObject
var reply_callback: JavaScriptObject
var waiting := {}
var next_request := 0
var local_path := LOCAL_PATH
var summary := {}

func _init(path := LOCAL_PATH) -> void:
	local_path = path
	if OS.has_feature("web") and str(JavaScriptBridge.eval("typeof window.xmasWallet")) == "object":
		web_window = JavaScriptBridge.get_interface("window")
		web_wallet = web_window.xmasWallet
		reply_callback = JavaScriptBridge.create_callback(on_web_reply)

func available() -> bool:
	return web_wallet != null or not OS.has_feature("web")

func can_open_world() -> bool:
	return web_window != null and str(JavaScriptBridge.eval("typeof window.xmasOpenWorld")) == "function"

func open_world(result_run_id := "") -> void:
	if can_open_world():
		web_window.xmasOpenWorld(result_run_id)

## 산타 체육관 (planning/santa-gym.md 1절). The web shell opens the gym page without the engine.
func can_open_gym() -> bool:
	return web_window != null and str(JavaScriptBridge.eval("typeof window.xmasOpenGym")) == "function"

func open_gym() -> void:
	if can_open_gym():
		web_window.xmasOpenGym()

## The growth line of a settled run's receipt: "산타 경험치 +161 · 힘 Lv 12 → 13". "" when the wallet sent none (native).
static func growth_line(receipt: Dictionary) -> String:
	var exp_info = receipt.get("exp", {})
	var level = receipt.get("level", {})
	if not exp_info is Dictionary or not level is Dictionary or exp_info.is_empty() or level.is_empty():
		return ""
	var who := "산타" if str(exp_info.get("kind", "")) == "santa" else "순록"
	var line := "%s 경험치 +%s · 힘 Lv %d" % [who, grouped(int(level.get("gained", 0))), int(level.get("from", 1))]
	if level.get("leveledUp", false):
		line += " → %d" % int(level.get("to", 1))
	return line

## "산타가 튼튼해졌어요!" when the body changed, "순록 힘이 올라갔어요!" for a plain level, "" otherwise.
static func grew_text(receipt: Dictionary) -> String:
	var level = receipt.get("level", {})
	if not level is Dictionary or not level.get("leveledUp", false):
		return ""
	var santa := str(receipt.get("exp", {}).get("kind", "")) == "santa"
	if level.get("tierChanged", false):
		return "산타가 튼튼해졌어요!" if santa else "순록이 튼튼해졌어요!"
	return "산타 힘이 올라갔어요!" if santa else "순록 힘이 올라갔어요!"

static func is_formal(song_id: String) -> bool:
	return SONG_LIMITS.has(song_id)

static func level_of(song_id: String) -> int:
	return SONG_LEVELS.get(song_id, [1, 100])[0]

## "×1.5" for a level-3 song.
static func multiplier_text(song_id: String) -> String:
	var percent: int = SONG_LEVELS.get(song_id, [1, 100])[1]
	return "×%d.%d" % [percent / 100, percent % 100 / 10]

static func need_for(song_id: String) -> int:
	return SONG_LIMITS.get(song_id, 0) * BUNDLE

## Bundles a song carries at a load percent: notes × percent ÷ 100, rounded down (loadOptions in the web rules).
static func load_bundles(song_id: String, percent: int) -> int:
	return SONG_LIMITS.get(song_id, 0) * percent / 100

## The biggest load at or below the preferred percent that the owned gifts cover; the minimum when none does.
static func load_percent_for(song_id: String, preferred: int, owned: int) -> int:
	var chosen: int = LOAD_PERCENT[0]
	for percent in LOAD_PERCENT:
		if percent <= preferred and load_bundles(song_id, percent) * BUNDLE <= owned:
			chosen = percent
	return chosen

## Only the web wallet settles a chosen load; the native memory wallet loads one bundle a note.
func supports_load() -> bool:
	return web_wallet != null

func request_summary(done: Callable) -> void:
	send({"type": "summary"}, done)

## A destination {"areaId", "target"} makes a delivery run land on that area when it settles (web only).
## `load_bundles` is how much the song carries: notes × 1, 1.5 or 2 (산타 체육관 10절). 0 loads one bundle a note.
func start_run(kind: String, song_id: String, done: Callable, destination := {}, load_bundles := 0) -> void:
	var command := {"type": "startRun", "runId": "%s-%d-%d" % [kind, Time.get_unix_time_from_system(), randi()],
		"kind": kind, "songId": song_id}
	if web_wallet != null and not destination.is_empty():
		command["areaId"] = str(destination["areaId"])
		command["target"] = int(destination["target"])
	if web_wallet != null and kind == "delivery" and load_bundles > 0:
		command["loadBundles"] = load_bundles
	send(command, done)

## Delivery runs pass the song grade: the web wallet adds a bonus (or drops a few gifts) by grade.
func finish_run(run_id: String, bundles: int, done: Callable, area_id := "", grade := "") -> void:
	var command := {"type": "finishRun", "runId": run_id, "bundles": bundles}
	if web_wallet != null and not area_id.is_empty():
		command["areaId"] = area_id
	if web_wallet != null and not grade.is_empty():
		command["grade"] = grade
	send(command, done)

## The country the player chose before the song: {"areaId", "name", "target", "sent"}, or {} for none.
func destination() -> Dictionary:
	if web_window == null or str(JavaScriptBridge.eval("typeof window.xmasDestination")) != "object":
		return {}
	var parsed = JSON.parse_string(str(JavaScriptBridge.eval("JSON.stringify(window.xmasDestination || {})")))
	if not parsed is Dictionary or not parsed.has("areaId"):
		return {}
	return parsed

func can_choose_destination() -> bool:
	return web_window != null and str(JavaScriptBridge.eval("typeof window.xmasChooseDestination")) == "function"

func choose_destination() -> void:
	if web_window != null and str(JavaScriptBridge.eval("typeof window.xmasChooseDestination")) == "function":
		web_window.xmasChooseDestination()

func cancel_run(run_id: String) -> void:
	if not run_id.is_empty():
		send({"type": "cancelRun", "runId": run_id}, Callable())

func send(command: Dictionary, done: Callable) -> void:
	if web_wallet != null:
		next_request += 1
		waiting[next_request] = done
		web_wallet.request(JSON.stringify(command), next_request, reply_callback)
		return
	if OS.has_feature("web"):
		reply.call_deferred(done, {"ok": false, "code": "SAVE_UNAVAILABLE"})
		return
	reply.call_deferred(done, apply_local(command))

func reply(done: Callable, result: Dictionary) -> void:
	if result.has("summary") and result["summary"] is Dictionary:
		summary = result["summary"]
	elif result.get("receipt", {}) is Dictionary and result.get("receipt", {}).has("balances"):
		var balances: Dictionary = result["receipt"]["balances"]
		if balances.has("owned"):
			summary.merge(balances, true)
	if done.is_valid():
		done.call(result)

func on_web_reply(arguments: Array) -> void:
	if arguments.size() < 2:
		return
	var id := int(arguments[0])
	var parsed = JSON.parse_string(str(arguments[1]))
	var result: Dictionary = parsed if parsed is Dictionary else {"ok": false, "code": "SAVE_UNAVAILABLE"}
	var done: Callable = waiting.get(id, Callable())
	waiting.erase(id)
	reply(done, result)

# Local rules mirror web/gift-wallet-core.mjs for runs. The world map (dispatch) is web only.
func apply_local(command: Dictionary) -> Dictionary:
	var file := ConfigFile.new()
	var loaded := file.load(local_path)
	if loaded != OK and loaded != ERR_FILE_NOT_FOUND:
		return {"ok": false, "code": "SAVE_UNAVAILABLE"}
	var wallet: Dictionary = file.get_value("wallet", "profile", {
		"owned": START_GIFTS, "ready": 0, "dispatched": 0, "earnedBundles": 0, "revision": 1})
	var runs: Dictionary = file.get_value("wallet", "runs", {})
	var result := {"ok": true}
	match str(command.get("type")):
		"summary":
			pass
		"startRun":
			var kind := str(command["kind"])
			var song := str(command.get("songId", ""))
			var need := need_for(song) if kind == "delivery" else 0
			if kind == "delivery" and need == 0:
				return {"ok": false, "code": "INVALID_AMOUNT"}
			if wallet["owned"] < need:
				return {"ok": false, "code": "INSUFFICIENT_STOCK", "need": need, "summary": wallet}
			runs[command["runId"]] = {"kind": kind, "songId": song, "max": need / BUNDLE, "status": "active"}
			result["receipt"] = {"runId": command["runId"], "status": "active"}
		"finishRun":
			var run: Dictionary = runs.get(command["runId"], {})
			var bundles := int(command["bundles"])
			if run.is_empty():
				return {"ok": false, "code": "UNKNOWN_RUN"}
			if run["status"] == "settled":
				return {"ok": true, "receipt": run["receipt"].merged({"replayed": true}), "summary": wallet}
			if run["status"] == "canceled":
				return {"ok": false, "code": "RUN_CANCELED"}
			var gifts := bundles * BUNDLE
			if run["kind"] == "punch":
				wallet["owned"] += gifts
				wallet["earnedBundles"] += bundles
			else:
				if bundles < 0 or bundles > run["max"] or wallet["owned"] < gifts:
					return {"ok": false, "code": "INVALID_AMOUNT"}
				wallet["owned"] -= gifts
				wallet["ready"] += gifts
			wallet["revision"] += 1
			run["status"] = "settled"
			run["receipt"] = {"kind": run["kind"], "bundles": bundles, "gifts": gifts,
				"balances": {"owned": wallet["owned"], "ready": wallet["ready"], "dispatched": wallet["dispatched"]}}
			runs[command["runId"]] = run
			result["receipt"] = run["receipt"]
		"cancelRun":
			var run: Dictionary = runs.get(command["runId"], {})
			if run.is_empty():
				return {"ok": false, "code": "UNKNOWN_RUN"}
			if run["status"] == "active":
				run["status"] = "canceled"
				runs[command["runId"]] = run
		_:
			return {"ok": false, "code": "UNKNOWN_COMMAND"}
	file.set_value("wallet", "profile", wallet)
	file.set_value("wallet", "runs", runs)
	if file.save(local_path) != OK:
		return {"ok": false, "code": "SAVE_UNAVAILABLE"}
	result["summary"] = wallet
	return result

static func short(gifts: int) -> String:
	if gifts >= 100_000_000:
		return trim(gifts / 100_000_000.0) + "억"
	if gifts >= 10_000:
		return trim(gifts / 10_000.0) + "만"
	return grouped(gifts)

static func trim(value: float) -> String:
	var text := str(floori(value)) if value >= 100.0 else str(floorf(value * 10.0) / 10.0)
	return text.trim_suffix(".0")

static func grouped(value: int) -> String:
	var digits := str(absi(value))
	var out := ""
	for i in range(digits.length()):
		if i > 0 and (digits.length() - i) % 3 == 0:
			out += ","
		out += digits[i]
	return ("-" if value < 0 else "") + out
