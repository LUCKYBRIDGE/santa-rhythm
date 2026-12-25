extends RefCounted
## 저사양·고사양 모드 (planning/game-feel.md, "화면 모드"). Chosen before a game starts, in the web lobby.
## Low keeps every cue that answers a finger or tells a grade; it only draws fewer decorations at a lower resolution.
## It is separate from "효과 줄이기", which is about motion a player does not want to see.

const SETTINGS := "user://settings.cfg"
# A frame this late is one the eye catches as a stutter. Longer gaps than PAUSED mean the page was hidden.
const SLOW_FRAME := 1.0 / 38.0
const PAUSED := 0.4
const ENOUGH_FRAMES := 300
# Slower than this on average (52 frames a second) asks for relief, tried for this many frames.
const BEHIND := 1.0 / 52.0
const RELIEF_TRIAL := 150

static var low := false

static func install() -> void:
	if OS.has_feature("web"):
		low = str(JavaScriptBridge.eval("window.xmasQuality === 'low' ? 'low' : 'high'")) == "low"
		return
	# Pictures and measurements can ask for a mode without touching the saved one.
	var asked := OS.get_environment("SANTA_QUALITY")
	if not asked.is_empty():
		low = asked == "low"
		return
	var settings := ConfigFile.new()
	low = settings.load(SETTINGS) == OK and settings.get_value("display", "quality", "high") == "low"

## Counts late frames while a round is played, so the lobby can suggest 저사양 after a choppy one.
class Watch:
	var frames := 0
	var slow := 0
	# The usual frame length lately, in seconds.
	var pace := 1.0 / 60.0
	# Whether part of the picture is being drawn less often to catch up, and how that is going.
	var relief := false
	var relief_frames := 0
	var pace_before := 0.0
	var relief_failed := false

	func start() -> void:
		frames = 0
		slow = 0
		pace = 1.0 / 60.0
		relief = false
		relief_frames = 0
		relief_failed = false

	func add(delta: float) -> void:
		if delta >= PAUSED:
			return
		frames += 1
		if delta > SLOW_FRAME:
			slow += 1
		pace = lerpf(pace, delta, 0.02)
		relief_frames += 1
		if relief and not relief_failed and relief_frames == RELIEF_TRIAL and pace > pace_before * 0.92:
			# Nothing gained: a phone saving power is held at 30 frames whatever is drawn. Give the picture back.
			relief = false
			relief_failed = true
		elif not relief and not relief_failed and relief_frames >= RELIEF_TRIAL and pace > BEHIND:
			relief = true
			relief_frames = 0
			pace_before = pace

	func choppy() -> bool:
		return frames >= ENOUGH_FRAMES and slow > frames * 0.2

	func report() -> void:
		if frames >= ENOUGH_FRAMES and OS.has_feature("web"):
			JavaScriptBridge.eval("window.xmasFrameReport && window.xmasFrameReport(%s)" % ("true" if choppy() else "false"))
