extends RefCounted

const Chart = preload("res://scripts/rhythm_chart.gd")
const Grades = preload("res://scripts/delivery_grade.gd")
const FEVER_CAPACITY := 100
const FEVER_BEATS := 4
const POINTS := {"okay":40, "good":70, "great":90, "perfect":100}
const MOOD := {"miss":-0.92, "bad":-0.72, "okay":0.08, "good":0.52, "great":0.80, "perfect":1.0}
const COMBO_CHARGE := [0, 1, 3]
const EPSILON := 0.000001

var chart: Chart
var score := 0
var raw_score := 0
var accuracy_sum := 0.0
var combo := 0
var best_combo := 0
var sleigh_tier := 0
var next_note := 0
var charge := 0
var fever_trigger_note := -1
var fever_start := INF
var fever_end := INF
var fever_play_time := 0.0
var village_mood := 0.0

func _init(song: Chart) -> void:
	chart = song

func update(results: Dictionary) -> void:
	while next_note < chart.notes.size():
		var note := chart.notes[next_note]
		if not results.has(note.id):
			return
		var result: Dictionary = results[note.id]
		var grade: String = result["grade"]
		village_mood = lerpf(village_mood, MOOD[grade], 0.24)
		var streak := combo + 1 if Grades.keeps_combo(grade) else 0
		var tier := combo_tier(streak)
		if streak > 0 and fever_trigger_note == -1:
			var rank: int = Grades.FEEDBACK[grade]["rank"]
			charge = mini(FEVER_CAPACITY, charge + rank + COMBO_CHARGE[tier])
			if charge == FEVER_CAPACITY:
				start_fever(note.id, result.get("at", note.finish))
		var multiplier := 2 if fever_note(note) else 1
		# Reward sustained timing across all notes, including misses. A later mistake never takes back points.
		accuracy_sum += float(result.get("accuracy", 0.0))
		var precision := clampf((accuracy_sum / (next_note + 1) - 70.0) / 20.0, 0.0, 1.0)
		var points := roundi(float(POINTS.get(grade, 0)) * (1.0 + tier * 0.25)) * multiplier
		raw_score += points
		if grade in ["great", "perfect"]:
			raw_score += floori(points * 2.0 * precision)
		if result.get("partial", false):
			raw_score += 10
		score = floori(raw_score / chart.speed)
		combo = combo + multiplier if streak > 0 else 0
		best_combo = maxi(best_combo, combo)
		sleigh_tier = maxi(sleigh_tier, combo_tier(combo))
		next_note += 1

func combo_tier(streak: int) -> int:
	return mini(2, floori(streak / 8.0))

func combo_bonus_percent() -> int:
	return combo_tier(combo) * 25

func start_fever(note_id: int, at: float) -> void:
	fever_trigger_note = note_id
	fever_start = at
	var deadline := at + chart.beat_seconds * FEVER_BEATS
	for rest in chart.rests:
		if rest.start >= deadline - EPSILON:
			break
		deadline += maxf(0.0, rest.finish - maxf(rest.start, at))
	fever_end = minf(deadline, chart.duration_seconds + 0.60)
	fever_play_time = played_fever_time(fever_end)

func gauge(at: float) -> float:
	if at < fever_start:
		return charge / float(FEVER_CAPACITY)
	if not fever_active(at):
		return 0.0
	return clampf(1.0 - played_fever_time(at) / fever_play_time, 0.0, 1.0)

func played_fever_time(at: float) -> float:
	var played := at - fever_start
	for rest in chart.rests:
		if rest.start >= at:
			break
		played -= maxf(0.0, minf(rest.finish, at) - maxf(rest.start, fever_start))
	return played

func fever_active(at: float) -> bool:
	return at >= fever_start and at < fever_end

func fever_note(note: Chart.Entry) -> bool:
	return note.id == fever_trigger_note or (note.id > fever_trigger_note \
		and note.finish > fever_start + EPSILON and note.finish <= fever_end + EPSILON)
