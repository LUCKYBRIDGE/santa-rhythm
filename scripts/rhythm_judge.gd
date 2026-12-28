extends RefCounted

const Chart = preload("res://scripts/rhythm_chart.gd")
const Grades = preload("res://scripts/delivery_grade.gd")
const EPSILON := 0.000001
const MIN_RESUME_HOLD := 0.095

signal resolved(result: Dictionary)
signal hold_interrupted(note: Chart.Entry)

var chart: Chart
var results: Dictionary = {}
var contacts: Dictionary = {}
var active: Dictionary = {}
var interrupted: Dictionary = {}
var candidates: Array[int] = [0, 0]
# Ignore one stray tap. Repeated empty presses suppress rewards until the player settles.
var pressed_rests := {}
var last_empty := -INF
var mash_until := -INF

func empty_press(time: float) -> bool:
	if time >= 0.0:
		if time - last_empty <= 0.55:
			mash_until = time + 0.65
		last_empty = time
	return false

var last_pressed: Chart.Entry

func _init(song: Chart) -> void:
	chart = song

func press(pad: int, contact: int, time: float, score_mode := false) -> bool:
	if pad < 0 or pad > 1 or contacts.has(contact):
		return false
	# A touch beginning during a rest cannot be carried forward to the next note.
	contacts[contact] = -1
	var rest := chart.rest_entry_at(time)
	if rest != null:
		pressed_rests[rest.id] = rest.ticks
	if rest != null or hold_on_pad(active, pad) != null:
		return empty_press(time)
	var paused := hold_on_pad(interrupted, pad)
	if paused != null:
		var lane := paused.lane
		var hold: Dictionary = interrupted[lane]
		if time <= float(hold["resume_by"]) + EPSILON:
			hold["gap"] = maxf(0.0, time - float(hold["lifted_at"]))
			hold["resumed"] = true
			contacts[contact] = hold["id"]
			active[lane] = hold
			interrupted.erase(lane)
			return true
		resolve_interruption(lane)

	var chosen := press_candidate(pad, time, score_mode)
	if chosen == null:
		return empty_press(time)

	contacts[contact] = chosen.id
	active[chosen.lane] = {"id": chosen.id, "pad": pad, "pressed": time, "mashing": time <= mash_until, "gap": 0.0, "resumed": false,
		"release_at": minf(chosen.silence_at, maxf(chosen.finish, time + chosen.rescue_hold()))}
	if last_pressed == null or last_pressed.id < chosen.id:
		last_pressed = chosen
	return true

func hold_on_pad(holds: Dictionary, pad: int) -> Chart.Entry:
	for hold in holds.values():
		if hold["pad"] == pad:
			return chart.entries[hold["id"]]
	return null

func press_candidate(pad: int, time: float, score_mode: bool, preview := false) -> Chart.Entry:
	var chosen: Chart.Entry
	var distance := INF
	for lane in range(2):
		if (not score_mode and lane != pad) or active.has(lane) or interrupted.has(lane):
			continue
		var notes: Array = chart.lanes[lane]
		for i in range(candidates[lane], notes.size()):
			var note: Chart.Entry = notes[i]
			var offset := time - note.start
			var lookahead := chart.beat_seconds * 1.1 if preview else note.press_window
			if offset < -lookahead - EPSILON:
				break
			if results.has(note.id) or offset > note.late_press_window + EPSILON:
				continue
			# Score mode plays in order; notes sharing the last start (a chord) stay open for the other hand.
			if score_mode and last_pressed != null and note.start < last_pressed.start - EPSILON:
				continue
			if absf(offset) < distance - EPSILON:
				chosen = note
				distance = absf(offset)
	return chosen

func pad_focus(pad: int, time: float, score_mode: bool) -> Chart.Entry:
	var note := hold_on_pad(active, pad)
	if note != null:
		return note
	note = hold_on_pad(interrupted, pad)
	if note != null and can_resume(note, time):
		return note
	if not score_mode:
		note = lane_focus(pad, time)
		if note != null and not is_holding(note) and not can_resume(note, time):
			return note
		return null
	if chart.rest_at(time):
		return null
	note = press_candidate(pad, time, true)
	return note if note != null else press_candidate(pad, time, true, true)

func in_press_window(note: Chart.Entry, time: float) -> bool:
	var offset := time - note.start
	return offset >= -note.press_window - EPSILON and offset <= note.late_press_window + EPSILON

func awaits_input(note: Chart.Entry, time: float) -> bool:
	if note.lane < 0 or results.has(note.id) or active.has(note.lane) or chart.rest_at(time):
		return false
	return can_resume(note, time) if interrupted.has(note.lane) else in_press_window(note, time)

func can_resume(note: Chart.Entry, time: float) -> bool:
	var hold: Dictionary = interrupted.get(note.lane, {})
	return hold.get("id", -1) == note.id and time <= float(hold["resume_by"]) + EPSILON

func lane_focus(lane: int, time: float) -> Chart.Entry:
	if active.has(lane):
		return chart.entries[active[lane]["id"]]
	if interrupted.has(lane):
		var interrupted_note: Chart.Entry = chart.entries[interrupted[lane]["id"]]
		if can_resume(interrupted_note, time):
			return interrupted_note
	var track: Array = chart.lanes[lane]
	for i in range(candidates[lane], track.size()):
		var note: Chart.Entry = track[i]
		if note.start > time + chart.beat_seconds * 1.1:
			break
		if not results.has(note.id) and time <= note.start + note.late_press_window + EPSILON:
			return note
	return null

func release(contact: int, time: float) -> void:
	if not contacts.has(contact):
		return

	var id: int = contacts[contact]
	contacts.erase(contact)
	if id < 0 or results.has(id):
		return

	var note: Chart.Entry = chart.entries[id]
	var hold: Dictionary = active[note.lane]
	var remaining := note.finish - time
	var sounded := time - maxf(note.start, hold["pressed"])
	if note.ticks >= 4 and not hold["resumed"] and sounded >= 0.035 \
			and remaining >= maxf(0.28, chart.beat_seconds * 0.65):
		hold["lifted_at"] = time
		hold["resume_by"] = minf(time + minf(0.42, chart.beat_seconds * 0.72), note.finish - MIN_RESUME_HOLD)
		interrupted[note.lane] = hold
		active.erase(note.lane)
		hold_interrupted.emit(note)
		return
	finish_hold(note, hold, time)

func resolve_interruption(lane: int) -> void:
	var hold: Dictionary = interrupted[lane]
	interrupted.erase(lane)
	finish_hold(chart.entries[hold["id"]], hold, hold["lifted_at"])

func finish_hold(note: Chart.Entry, hold: Dictionary, time: float) -> void:
	var pressed: float = hold["pressed"]
	var release_at: float = hold["release_at"]
	if time > note.release_deadline(release_at) + EPSILON:
		late(note, hold)
		return

	var gap: float = hold["gap"]
	var held_time := time - pressed - gap
	var start_error := pressed - note.start
	var end_error := time - note.finish
	var held_error := held_time - note.duration()
	var accuracy := timing_accuracy(note, maxf(absf(start_error),
		maxf(absf(end_error), absf(held_error) * 0.78)))
	var needed_hold := clampf((note.finish - pressed) * 0.60, 0.035, 0.095)
	if start_error > note.delivery_window + EPSILON and held_time >= needed_hold:
		var recovery_accuracy := timing_accuracy(note, absf(time - release_at))
		accuracy = maxf(accuracy, minf(79.0, recovery_accuracy))
	elif held_time < minf(note.rescue_hold() * 0.50, needed_hold):
		accuracy = minf(accuracy, 59.0)
	if hold["resumed"]:
		accuracy = minf(94.9, minf(accuracy, timing_accuracy(note, gap)))
	var partial: bool = (hold["mashing"] or time <= mash_until) and accuracy >= 60.0 and held_time + EPSILON >= note.duration() * 0.45
	if hold["mashing"] or time <= mash_until or (start_error <= note.delivery_window and held_time + EPSILON < note.duration() * 0.45):
		accuracy = minf(accuracy, 59.0)
	var grade := Grades.for_accuracy(accuracy)

	var reason := "aligned"
	if grade != "perfect":
		if hold["resumed"] and gap >= maxf(absf(start_error), absf(end_error)):
			reason = "interrupted_hold"
		elif absf(held_error) > maxf(absf(start_error), absf(end_error)) + EPSILON:
			reason = "short_hold" if held_error < 0.0 else "long_hold"
		elif absf(end_error) >= absf(start_error):
			reason = "early_release" if end_error < 0.0 else "late_release"
		else:
			reason = "early_press" if start_error < 0.0 else "late_press"

	var effect_at := maxf(time, note.finish) if grade == "bad" else time
	finish(note, grade, reason, effect_at, accuracy,
		{"start": start_error, "end": end_error, "hold": held_error, "gap": gap}, hold["pad"], partial)

static func timing_accuracy(note: Chart.Entry, error: float) -> float:
	var dead_zone := minf(0.037, note.delivery_window * 0.38)
	# Keep a frame of input tolerance, then judge the error in the song's original tempo.
	if note.speed > 1.0:
		dead_zone = maxf(0.018, dead_zone / note.speed)
	var scale := clampf(note.duration() * 0.75, 0.27 / note.speed, 0.49 / note.speed)
	# Round down to tenths so the displayed score and the threshold always agree.
	return floorf(clampf(100.0 - maxf(0.0, error - dead_zone) / scale * 100.0, 0.0, 100.0) * 10.0 + EPSILON) / 10.0

func cancel(contact: int, time: float) -> void:
	var id: int = contacts.get(contact, -1)
	contacts.erase(contact)
	if id >= 0 and not results.has(id):
		var note: Chart.Entry = chart.entries[id]
		finish(note, "miss", "canceled", maxf(note.finish, time), 0.0, {}, active[note.lane]["pad"])

func advance(time: float) -> void:
	for lane in range(2):
		if interrupted.has(lane) and time > float(interrupted[lane]["resume_by"]) + EPSILON:
			resolve_interruption(lane)
		if active.has(lane):
			var holding: Dictionary = active[lane]
			var note: Chart.Entry = chart.entries[holding["id"]]
			var release_at: float = holding["release_at"]
			if time > note.release_deadline(release_at) + EPSILON:
				late(note, holding)

		var track: Array = chart.lanes[lane]
		while candidates[lane] < track.size():
			var note: Chart.Entry = track[candidates[lane]]
			if results.has(note.id):
				candidates[lane] += 1
			elif time > note.start + note.late_press_window + EPSILON \
					and not is_holding(note) and not can_resume(note, time):
				finish(note, "miss", "no_input", note.finish)
				candidates[lane] += 1
			else:
				break

func rewind(time: float) -> void:
	contacts.clear()
	active.clear()
	interrupted.clear()
	last_pressed = null
	for rest in chart.rests:
		if rest.start >= time - EPSILON: pressed_rests.erase(rest.id)
	last_empty = -INF
	mash_until = -INF
	candidates = [0, 0]
	for note in chart.notes:
		if note.start >= time - EPSILON:
			results.erase(note.id)
	for lane in range(2):
		var track: Array = chart.lanes[lane]
		while candidates[lane] < track.size() and results.has(track[candidates[lane]].id):
			candidates[lane] += 1

func is_holding(note: Chart.Entry) -> bool:
	return active.has(note.lane) and active[note.lane]["id"] == note.id

func song_accuracy() -> float:
	var total := 0.0
	for result in results.values():
		total += float(result["accuracy"])
	return floorf(total * 10.0 / maxi(1, chart.notes.size()) + EPSILON) / 10.0

func late(note: Chart.Entry, hold: Dictionary) -> void:
	var deadline := note.release_deadline(hold["release_at"])
	var start_error: float = hold["pressed"] - note.start
	var error := maxf(float(hold["gap"]), maxf(absf(start_error), deadline - note.finish))
	var accuracy := minf(59.0, timing_accuracy(note, error))
	finish(note, "bad", "late_release", deadline, accuracy, {"start": start_error, "gap": hold["gap"]}, hold["pad"])

func finish(note: Chart.Entry, grade: String, reason: String, at: float, accuracy := 0.0, errors: Dictionary = {}, pad := -1, partial := false) -> void:
	if results.has(note.id):
		return
	if is_holding(note):
		active.erase(note.lane)
	var result := {"id": note.id, "lane": note.lane, "pad": note.lane if pad < 0 else pad, "grade": grade, "reason": reason,
		"at": at, "accuracy": accuracy, "errors": errors, "partial": partial}
	results[note.id] = result
	resolved.emit(result)
