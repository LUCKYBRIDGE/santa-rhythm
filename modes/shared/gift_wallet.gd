extends RefCounted
## Godot side of the shared gift wallet (contract v1).
## On the web every command goes to window.xmasWallet (IndexedDB) and the reply arrives after commit.
## Elsewhere a small local file keeps the same rules for start, finish, cancel and summary.

const BeatReview = preload("res://modes/shared/beat_review.gd")
const BUNDLE := 10_000
const START_GIFTS := 5_000_000
# Mirrors web/gift-wallet-core.mjs (a wallet test checks both tables against the charts).
const SONG_LIMITS := {"silent": 47, "saint": 48, "carol": 69, "noel": 72, "joy": 100, "wish": 82,
	"jingle": 125, "godrest": 92, "angels": 158, "ode": 142, "rush": 186, "bells": 201}
# Song → [difficulty 1–5, percent its successful notes deliver].
const SONG_LEVELS := {"silent": [1, 100], "saint": [1, 100], "carol": [2, 120], "noel": [2, 120], "joy": [2, 120], "wish": [3, 150],
	"jingle": [3, 150], "godrest": [3, 150], "angels": [4, 180], "ode": [4, 180], "rush": [5, 220], "bells": [5, 220]}
# 빠르기 (percent of the song's own tempo) → percent on top of the song's difficulty. Mirrors SPEED_BONUS in the web rules.
const SPEED_BONUS := {100: 100, 125: 120, 150: 150, 175: 180, 200: 220, 250: 280, 300: 350}
const GRADE_BONUS := {"perfect": 30, "great": 20, "good": 10, "okay": 0, "bad": -10}
const LOCAL_PATH := "user://gift_wallet.cfg"
# 곡에 싣는 양(산타 체육관 10절): 음표 수 × 100·150·200%. Mirrors LOAD_PERCENT in web/santa-gym-core.mjs.
const LOAD_PERCENT := [100, 150, 200]
# 산타 체육관 성장 표. Mirrors LEVELS, TIER_START and TIER_PERCENT in web/santa-gym-core.mjs (a growth test checks them).
# LEVEL_EXP[kind][L − 1] = exp that reaches 힘 Lv L. The wallet decides levels; Godot only previews and animates them.
const LEVEL_EXP := {
	"santa": [0, 40, 130, 250, 390, 570, 770, 990, 1240, 1500, 1790, 2090, 2410, 2750, 3110, 3490, 3880, 4290, 4710, 5150, 5610, 6080, 6560, 7060, 7580, 8100, 8650, 9200, 9770, 10350, 10950, 11560, 12180, 12810, 13460, 14120, 14790, 15470, 16170, 16880, 17600, 18330, 19070, 19830, 20590, 21370, 22160, 22960, 23770, 24600],
	"reindeer": [0, 100, 300, 580, 940, 1350, 1830, 2360, 2940, 3570, 4240, 4970, 5730, 6540, 7390, 8280, 9220, 10190, 11190, 12240, 13320, 14430, 15590, 16770, 17990, 19250, 20530, 21850, 23200, 24590, 26000, 27450, 28920, 30430, 31960, 33530, 35130, 36750, 38400, 40080, 41790, 43530, 45300, 47090, 48910, 50760, 52630, 54540, 56460, 58420],
}
const TIER_START := [1, 4, 9, 15, 22, 30, 40, 50]
const TIER_PERCENT := [100, 110, 125, 140, 160, 180, 200, 250]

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
	var vigor := int(receipt.get("vigorExp", 0))
	if vigor > 0:
		line += "\n경험치에 오늘의 기운 +%s 포함" % grouped(vigor)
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

## 힘 Lv 1–50 for an exp (levelOf in the web rules).
static func growth_level(kind: String, exp_value: int) -> int:
	var table: Array = LEVEL_EXP.get(kind, LEVEL_EXP["santa"])
	var level := 1
	while level < table.size() and exp_value >= int(table[level]):
		level += 1
	return level

## 체형 1–8 for a level.
static func growth_tier(level: int) -> int:
	var tier := 1
	while tier < TIER_START.size() and level >= int(TIER_START[tier]):
		tier += 1
	return tier

## Exp that reaches a level (level 1 → 0).
static func level_exp(kind: String, level: int) -> int:
	var table: Array = LEVEL_EXP.get(kind, LEVEL_EXP["santa"])
	return int(table[clampi(level, 1, table.size()) - 1])

static func growth_percent(kind: String, exp_value: int) -> int:
	return int(TIER_PERCENT[growth_tier(growth_level(kind, exp_value)) - 1])

## The wallet summary's exp for a kind, or -1 when the wallet keeps no growth (native memory wallet).
static func summary_exp(wallet_summary: Dictionary, kind: String) -> int:
	var key := "santaExp" if kind == "santa" else "reindeerExp"
	return int(wallet_summary[key]) if wallet_summary.has(key) else -1

## Exp that still counts twice today (오늘의 기운, web rules vigorLeft); 0 without growth.
static func vigor_left(wallet_summary: Dictionary, kind: String) -> int:
	var left = wallet_summary.get("vigorLeft", {})
	return int(left.get(kind, 0)) if left is Dictionary else 0

## The start-screen growth line (planning/santa-gym-fun.md 4절): {text, gold}. `expected` is the exp a good run
## would add. Empty text at level 50 or without growth.
static func growth_preview(kind: String, exp_value: int, expected: int, vigor := 0) -> Dictionary:
	if exp_value < 0:
		return {"text": "", "gold": false}
	var level := growth_level(kind, exp_value)
	var who := "산타" if kind == "santa" else "순록"
	if level >= LEVEL_EXP[kind].size():
		return {"text": "", "gold": false}
	var next := level_exp(kind, level + 1)
	expected += mini(expected, vigor)
	var today := " · 오늘의 기운 ×2" if vigor > 0 else ""
	if expected > 0 and exp_value + expected >= next:
		if growth_tier(level + 1) > growth_tier(level):
			return {"text": "이번 판 잘하면 %s 몸이 바뀌어요!" % who + today, "gold": true}
		return {"text": "이번 판 잘하면 %s Lv %d!" % [who, level + 1] + today, "gold": true}
	return {"text": "%s Lv %d · 다음 레벨까지 경험치 %s" % [who, level, grouped(next - exp_value)] + today, "gold": false}

## Exp a good punch round adds: the best round so far with 산타 힘 (punchSettle: collected bundles).
static func punch_expectation(best_bundles: int, santa_exp: int) -> int:
	return best_bundles * growth_percent("santa", santa_exp) / 100

## Preview a run with every note great: base delivery plus the full precision bonus.
static func delivery_expectation(song_id: String, carried: int, reindeer_exp: int, speed := 100) -> int:
	var level_pct := level_percent(song_id, speed)
	return 3 * ((carried * 100 / speed) * level_pct * (100 + int(GRADE_BONUS["great"])) * growth_percent("reindeer", reindeer_exp) / 1_000_000)

static func is_formal(song_id: String) -> bool:
	return SONG_LIMITS.has(song_id)

static func level_of(song_id: String) -> int:
	return SONG_LEVELS.get(song_id, [1, 100])[0]

## Speed scales the stock, never the difficulty multiplier.
static func level_percent(song_id: String, _speed := 100) -> int:
	return int(SONG_LEVELS.get(song_id, [1, 100])[1])

## "×1.5" for a level-3 song at its own tempo.
static func multiplier_text(song_id: String, speed := 100) -> String:
	var percent := level_percent(song_id, speed)
	var label := "×%d.%d" % [percent / 100, percent % 100 / 10]
	return label if speed == 100 else label + " · 약 %d%%" % roundi(10000.0 / speed)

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
func start_run(kind: String, song_id: String, done: Callable, destination := {}, load_bundles := 0, speed := 100) -> void:
	var command := {"type": "startRun", "runId": "review2-%s-%d-%d" % [kind, Time.get_unix_time_from_system(), randi()],
		"kind": kind, "songId": song_id}
	if web_wallet != null and not destination.is_empty():
		command["areaId"] = str(destination["areaId"])
		command["target"] = int(destination["target"])
	if web_wallet != null and kind == "delivery" and load_bundles > 0:
		command["loadBundles"] = load_bundles
	if kind == "delivery" and speed != 100:
		command["speed"] = speed
	send(command, done)

## Delivery runs pass the song grade: the web wallet adds a bonus (or drops a few gifts) by grade.
func finish_run(run_id: String, bundles: int, done: Callable, area_id := "", grade := "", note_accuracy: Array[int] = [], review: Dictionary = {}) -> void:
	var command := {"type": "finishRun", "runId": run_id, "bundles": bundles}
	if web_wallet != null and not area_id.is_empty():
		command["areaId"] = area_id
	if web_wallet != null and not grade.is_empty():
		command["grade"] = grade
	if not review.is_empty():
		command["review"] = review
	if not note_accuracy.is_empty():
		command["noteAccuracy"] = note_accuracy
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

# A pending quiz belongs to this wallet, even if the player opens the other game.
func resume_review(owner: Control, ready: Callable) -> bool:
	if web_wallet == null:
		return false
	var json := str(web_wallet.pendingReview())
	if json.is_empty():
		return false
	var saved = JSON.parse_string(json)
	if not saved is Dictionary:
		return false
	var quiz := BeatReview.new()
	owner.add_child(quiz)
	quiz.restore(saved)
	quiz.completed.connect(func(report: Dictionary):
		if str(saved.claim.get("runId","")).is_empty():
			ready.call()
			return
		var payment := {"type":"finishRun","runId":saved.claim.runId,"bundles":saved.claim.bundles,
			"review":report,"recovered":true}
		for field in ["areaId","grade","noteAccuracy"]:
			if saved.claim.has(field):
				payment[field] = saved.claim[field]
		send(payment,func(result: Dictionary):
			web_wallet.reviewResult(JSON.stringify(result))
			ready.call())
	,CONNECT_ONE_SHOT)
	return true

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

# Same tenths and rounding as web/gift-wallet-core.mjs precisionPercent.
static func precision_percent(values: Array, hits: int) -> int:
	var total := 0
	var extra := 0.0
	for i in range(values.size()):
		total += int(values[i])
		if values[i] >= 900:
			extra += clampf(float(total) / (i + 1) - 700.0, 0.0, 200.0)
	return floori(extra / hits + 1e-9) if hits > 0 else 0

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
			if not SPEED_BONUS.has(command.get("speed", 100)):
				return {"ok": false, "code": "INVALID_AMOUNT"}
			if kind == "delivery" and need == 0:
				return {"ok": false, "code": "INVALID_AMOUNT"}
			if wallet["owned"] < need:
				return {"ok": false, "code": "INSUFFICIENT_STOCK", "need": need, "summary": wallet}
			runs[command["runId"]] = {"kind": kind, "songId": song, "max": need / BUNDLE, "speed": command.get("speed", 100), "status": "active"}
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
			var speed := int(run.get("speed", 100))
			var used_bundles := bundles * 100 / speed
			var gifts := used_bundles * BUNDLE
			var extra := 0
			var review: Dictionary = command.get("review",{})
			if str(command["runId"]).begins_with("review2-") and review.is_empty():
				return {"ok":false,"code":"REVIEW_REQUIRED"}
			var quality := 100
			var bonus := BeatReview.bonus(review.answers) if not review.is_empty() else 0
			if run["kind"] == "punch":
				if not review.is_empty():
					quality = 100 * int(review.opened) / maxi(1,review.opened + review.missed + review.empty)
					gifts = BeatReview.amount(bundles,quality,bonus) * BUNDLE
				wallet["owned"] += gifts
				wallet["earnedBundles"] += gifts / BUNDLE
			else:
				if bundles < 0 or bundles > run["max"] or wallet["owned"] < gifts:
					return {"ok": false, "code": "INVALID_AMOUNT"}
				wallet["owned"] -= gifts
				extra = used_bundles * precision_percent(command.get("noteAccuracy", []), bundles) / 100
				if not review.is_empty():
					var sum := 0
					for value in command.noteAccuracy: sum += int(value)
					quality = sum / (10 * command.noteAccuracy.size())
				gifts = BeatReview.amount(used_bundles + extra, quality, bonus) * BUNDLE
				wallet["ready"] += gifts
			wallet["revision"] += 1
			run["status"] = "settled"
			run["receipt"] = {"kind": run["kind"], "bundles": bundles, "gifts": gifts, "loadedBundles": used_bundles, "precisionBundles": extra, "speed": speed, "playPct": BeatReview.rate(quality), "reviewPct":bonus,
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
