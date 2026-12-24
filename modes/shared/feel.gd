extends RefCounted
## Shared game feel for both games: named haptic patterns and trauma-based screen shake.
## Patterns are tuned as a family: light ticks for single inputs, rising rhythms for bigger rewards,
## and a dull double buzz for losses. Rewards always vibrate longer than mistakes.

const SETTINGS := "user://settings.cfg"

# name: [priority, strength (native), on/off pattern in ms]
const PATTERNS := {
	"tick": [0, 0.25, [10]],
	"tap": [1, 0.45, [16]],
	"tap_exact": [1, 0.62, [24]],
	"hit": [1, 0.55, [22]],
	"hit_2": [1, 0.62, [26]],
	"hit_3": [1, 0.70, [30]],
	"open_1": [2, 0.75, [36]],
	"open_2": [2, 0.80, [30, 34, 40]],
	"open_3": [2, 0.88, [28, 30, 28, 30, 52]],
	"open_4": [3, 1.00, [26, 26, 26, 26, 26, 26, 78]],
	"rest_open": [3, 0.90, [24, 60, 24, 60, 110]],
	"combo_tier": [3, 0.85, [18, 28, 18, 28, 64]],
	"combo_break": [2, 0.50, [48, 46, 48]],
	"miss": [1, 0.30, [14]],
	"count": [1, 0.40, [20]],
	"go": [2, 0.80, [70]],
	"final_second": [2, 0.65, [34]],
	"time_up": [3, 1.00, [140]],
	"okay": [1, 0.35, [16]],
	"good": [1, 0.55, [24]],
	"great": [1, 0.72, [34]],
	"perfect": [2, 0.90, [44]],
	"fever": [3, 1.00, [30, 30, 30, 30, 30, 30, 130]],
	"record": [3, 1.00, [50, 60, 50, 60, 180]],
	"reward": [2, 0.80, [40, 50, 80]],
	"test": [3, 1.00, [160]],
}

## 진동 세게: a phone's motor cannot be turned up from a web page, but a longer pulse is felt as a stronger one.
const STRONG_PULSE := 1.7

class Haptics:
	var enabled := true
	var strong := false
	var busy_until := 0
	var busy_priority := -1
	var navigator: JavaScriptObject
	var activation: JavaScriptObject
	var arrays := {}
	var pending := ""
	var pending_deadline := 0

	func _init() -> void:
		var settings := ConfigFile.new()
		if settings.load(SETTINGS) == OK:
			enabled = settings.get_value("accessibility", "vibration", true)
			strong = settings.get_value("accessibility", "vibration_strong", false)
		if OS.has_feature("web") and str(JavaScriptBridge.eval("typeof navigator.vibrate")) == "function":
			navigator = JavaScriptBridge.get_interface("navigator")
			activation = navigator.userActivation
			prepare()

	## The pulses and gaps in ms as they are sent: only the pulses (every other number) grow.
	func steps_for(name: String) -> Array:
		var steps: Array = PATTERNS[name][2].duplicate()
		if strong:
			for i in range(0, steps.size(), 2):
				steps[i] = roundi(steps[i] * STRONG_PULSE)
		return steps

	func prepare() -> void:
		for name in PATTERNS:
			var steps := steps_for(name)
			# new Array(n) with one number makes an empty array, so single pulses stay plain numbers.
			if steps.size() > 1:
				var pattern: JavaScriptObject = JavaScriptBridge.create_object("Array")
				for step in steps:
					pattern.push(step)
				arrays[name] = pattern
			else:
				arrays[name] = steps[0]

	func supported() -> bool:
		return navigator != null or OS.get_name() in ["Android", "iOS"]

	func play(name: String) -> bool:
		if not enabled or not PATTERNS.has(name):
			return false
		var spec: Array = PATTERNS[name]
		var now := Time.get_ticks_msec()
		if now < busy_until and spec[0] < busy_priority:
			return false
		# A fresh page can vibrate only after the first finger lifts: keep the strongest request briefly.
		if activation != null and not bool(activation.hasBeenActive):
			if pending.is_empty() or spec[0] >= PATTERNS[pending][0]:
				pending = name
				pending_deadline = now + 300
			return false
		return fire(name)

	func flush() -> void:
		if pending.is_empty():
			return
		var name := pending
		pending = ""
		if Time.get_ticks_msec() <= pending_deadline:
			fire(name)

	func fire(name: String) -> bool:
		var spec: Array = PATTERNS[name]
		var total := 0
		for step in steps_for(name):
			total += int(step)
		if navigator != null:
			if not bool(navigator.vibrate(arrays[name])):
				return false
		elif OS.get_name() in ["Android", "iOS"]:
			Input.vibrate_handheld(total, minf(1.0, spec[1] * (1.4 if strong else 1.0)))
		else:
			return false
		busy_until = Time.get_ticks_msec() + total
		busy_priority = spec[0]
		return true

	func stop() -> void:
		pending = ""
		if Time.get_ticks_msec() < busy_until and navigator != null:
			navigator.vibrate(0)
		busy_until = 0
		busy_priority = -1

	func label() -> String:
		return "진동 끔" if not enabled else "진동 세게" if strong else "진동 켬"

	## One button goes round: 켬 → 세게 → 끔.
	func next_level() -> void:
		var was_strong := strong
		strong = enabled and not strong
		if navigator != null:
			prepare()
		set_enabled(not (enabled and was_strong))
		play("reward")

	func set_enabled(value: bool) -> void:
		enabled = value
		if not value:
			stop()
		var settings := ConfigFile.new()
		settings.load(SETTINGS)
		settings.set_value("accessibility", "vibration", enabled)
		settings.set_value("accessibility", "vibration_strong", strong)
		settings.save(SETTINGS)

## Trauma shake: offset = max * trauma², so small hits barely move and big moments really land.
class Shake:
	const MAX_OFFSET := 16.0
	const MAX_ROTATION := 0.018
	const DECAY := 2.6
	const PUSH_STIFFNESS := 900.0
	const PUSH_DAMPING := 32.0
	const ZOOM := 0.022
	var trauma := 0.0
	var swell := 0.0
	var time := 0.0
	var push := Vector2.ZERO
	var push_speed := Vector2.ZERO
	var reduced := false

	func add(amount: float) -> void:
		if not reduced:
			trauma = minf(1.0, trauma + amount)

	## Knocks the picture one way; a stiff spring brings it back with one small overshoot.
	func kick(direction: Vector2, pixels: float) -> void:
		if not reduced:
			push = (push + direction * pixels).limit_length(MAX_OFFSET)

	## The whole picture jumps toward the player and settles back.
	func bump(amount: float) -> void:
		if not reduced:
			swell = minf(1.0, maxf(swell, amount))

	func zoom() -> float:
		return 1.0 + ZOOM * swell * swell

	func update(delta: float) -> void:
		time += delta
		swell = maxf(0.0, swell - delta * 5.0)
		var left := minf(delta, 0.1)
		while left > 0.0:
			var step := minf(left, 1.0 / 120.0)
			push_speed += (push * -PUSH_STIFFNESS - push_speed * PUSH_DAMPING) * step
			push += push_speed * step
			left -= step
		trauma = maxf(0.0, trauma - DECAY * delta)

	func offset() -> Vector2:
		var power := trauma * trauma
		return Vector2(noise(time * 31.0, 1.3), noise(time * 29.0, 7.1)) * MAX_OFFSET * power + push

	func rotation() -> float:
		return noise(time * 23.0, 4.7) * MAX_ROTATION * trauma * trauma

	func noise(x: float, seed_value: float) -> float:
		return (sin(x + seed_value) * 0.6 + sin(x * 1.73 + seed_value * 2.1) * 0.3 + sin(x * 3.11 + seed_value) * 0.1)

	func clear() -> void:
		trauma = 0.0
		swell = 0.0
		push = Vector2.ZERO
		push_speed = Vector2.ZERO

static func load_reduced_effects() -> bool:
	var settings := ConfigFile.new()
	return settings.load(SETTINGS) == OK and settings.get_value("accessibility", "reduced_effects", false)
