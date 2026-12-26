extends Node

const Chart = preload("res://scripts/rhythm_chart.gd")
const RELEASE_SECONDS := 0.035
const SAMPLE_PITCH := 60

var sample: AudioStream
# A faster recording sounds higher by the same ratio, so the lead follows it to stay in tune.
var speed := 1.0
var voices: Array[AudioStreamPlayer] = []
var held: Array[Chart.Entry] = [null, null, null]
var release_times: Array[float] = [0.0, 0.0, 0.0]
var releases: Array[Tween] = [null, null, null]

func _ready() -> void:
	for lane in range(3):
		var voice := AudioStreamPlayer.new()
		add_child(voice)
		voices.append(voice)

func play(note: Chart.Entry, at: float, release_at: float) -> void:
	var lane := note.lane
	stop_voice(lane)
	held[lane] = note
	release_times[lane] = release_at
	var voice := voices[lane]
	voice.stream = sample
	voice.pitch_scale = pow(2.0, (note.pitch - SAMPLE_PITCH) / 12.0) * speed
	var full_volume_window := minf(0.045, note.delivery_window)
	var error := absf(at - note.start)
	var tolerance := note.press_window if at < note.start else note.late_press_window
	var softness := clampf(inverse_lerp(full_volume_window, tolerance, error), 0.0, 1.0)
	voice.volume_db = lerpf(-2.0, -8.0, softness)
	voice.play()

func release(lane: int, id: int) -> void:
	if held[lane] == null or held[lane].id != id:
		return
	held[lane] = null
	var voice := voices[lane]
	var fade := create_tween()
	releases[lane] = fade
	fade.tween_property(voice, "volume_db", -60.0, RELEASE_SECONDS)
	fade.tween_callback(voice.stop)

func advance(at: float) -> void:
	for lane in range(3):
		var note := held[lane]
		if note != null and at >= release_times[lane]:
			release(lane, note.id)

func stop() -> void:
	for lane in range(voices.size()):
		stop_voice(lane)

func stop_voice(lane: int) -> void:
	held[lane] = null
	if releases[lane] != null:
		releases[lane].kill()
		releases[lane] = null
	voices[lane].stop()
