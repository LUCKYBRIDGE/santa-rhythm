extends SceneTree
const SolveReview = preload("res://tests/solve_review.gd")

const Quality = preload("res://modes/shared/quality.gd")
const Chart = preload("res://scripts/rhythm_chart.gd")
const Judge = preload("res://scripts/rhythm_judge.gd")
const Grades = preload("res://scripts/delivery_grade.gd")
const Progress = preload("res://scripts/song_progress.gd")
const BeatMarks = preload("res://scripts/beat_marks.gd")
const Track = preload("res://scripts/track_view.gd")
const Review = preload("res://scripts/round_review.gd")
const Records = preload("res://scripts/delivery_records.gd")
const Game = preload("res://scripts/game.gd")
const GiftWallet = preload("res://modes/shared/gift_wallet.gd")
const Feel = preload("res://modes/shared/feel.gd")

var failures := 0

func _initialize() -> void:
	call_deferred("run")

func check(condition: bool, message: String) -> void:
	if not condition:
		failures += 1
		push_error(message)

# 저사양 draws the village less often only while that really makes frames shorter.
func test_relief() -> void:
	var watch := Quality.Watch.new()
	watch.start()
	for i in range(600):
		watch.add(1.0 / 60.0)
	check(not watch.relief, "A smooth round keeps the whole picture")
	for i in range(1500):
		watch.add(1.0 / 58.0 if watch.relief else 1.0 / 40.0)
	check(watch.relief and not watch.relief_failed, "A slow phone that gets faster keeps the relief")
	watch.start()
	for i in range(1500):
		watch.add(1.0 / 30.0)
	check(not watch.relief and watch.relief_failed, "A phone held at 30 frames gets its picture back")

func fixture() -> Chart:
	return Chart.load_data({"bpm":120,"intro_beats":4,"title":"fixture","audio":"",
		"spans":[[8,60],[1,64],[1,67],[2,-1],[4,65]]})

func run() -> void:
	test_relief()
	var spam := Judge.new(fixture())
	for i in range(5):
		spam.press(0, i, 2.55 + i * 0.08)
		spam.release(i, 2.59 + i * 0.08)
	spam.press(0, 10, 3.0, true)
	spam.release(10, 4.0)
	check(spam.results[4]["grade"] == "bad" and spam.results[4]["partial"], "Repeated empty taps cannot earn the next note")
	test_handover()
	test_score_handover()
	test_windows()
	test_late_press_grace()
	test_interrupted_hold()
	test_judgment_grades()
	test_precision_bonus()
	preload("res://tests/review_touch.gd").exercise(root,check)
	test_fever()
	test_beat_marks_and_lighting()
	test_push()
	test_vibration_levels()
	test_review_sections()
	test_timing_review()
	test_local_records()
	test_measure_records()
	test_rest_and_rewind()
	test_chart()
	test_two_hands()
	await test_scene()
	if failures == 0:
		print("PASS: rhythm windows, handover, replay, chart excerpts, local records, and scene.")
	quit(0 if failures == 0 else 1)

func test_push() -> void:
	var shake := Feel.Shake.new()
	shake.kick(Vector2.UP, 10.0)
	check(is_equal_approx(shake.offset().y, -10.0), "A kick should move the picture on the same frame")
	for i in range(30):
		shake.update(1.0 / 60.0)
	check(shake.offset().length() < 0.2, "A kick should settle within half a second")
	for i in range(20):
		shake.kick(Vector2.UP, 10.0)
	check(shake.offset().length() <= shake.MAX_OFFSET + 0.01, "Rapid punches must not push the picture off the screen")
	shake.update(1.0)
	check(shake.offset().is_finite() and shake.offset().length() <= shake.MAX_OFFSET, "A slow frame must not blow up the spring")
	shake.clear()
	shake.reduced = true
	shake.kick(Vector2.UP, 10.0)
	check(shake.offset() == Vector2.ZERO, "Reduced effects should ignore kicks")

func test_beat_marks_and_lighting() -> void:
	check(is_equal_approx(BeatMarks.span_width(1, 20), 10.0), "An eighth note should use only one half-mark")
	check(is_equal_approx(BeatMarks.span_width(2, 20), 20.0), "A quarter note should use one complete mark")
	check(is_equal_approx(BeatMarks.span_width(3, 20), 35.6), "A dotted quarter should add one half-mark")
	check(Track.note_name(8, false) == "온음표" and Track.note_name(4, false) == "2분음표"
		and Track.note_name(1, true) == "8분쉼표", "Beat marks should accompany the actual notation names")
	var spans: Array = []
	for i in range(21):
		spans.append([2, 60])
		if i == 6 or i == 13:
			spans.append([2, -1])
	var song: Chart = Chart.load_data({"bpm":120,"intro_beats":4,"title":"lighting","audio":"","spans":spans})
	var progress := Progress.new(song)
	var results: Dictionary = {}
	for i in range(song.notes.size()):
		var grade := "miss" if i < 7 else "perfect"
		results[song.notes[i].id] = {"grade":grade}
		progress.update(results)
		if i == 6:
			check(progress.village_mood < -0.75, "A stretch of misses should gradually cool the scene")
			var mood := progress.village_mood
			progress.update(results)
			check(progress.village_mood == mood, "A rest or repeated update must leave the lighting mood alone")
		elif i == 20:
			check(progress.village_mood > 0.90, "Good play should bring the warm sky back after a rough start")
	var rebuilt := Progress.new(song)
	rebuilt.update(results)
	check(is_equal_approx(progress.village_mood, rebuilt.village_mood), "Rebuilding should preserve lighting at the replay point")

func test_review_sections() -> void:
	var song: Chart = Chart.load_data({"bpm":120,"intro_beats":4,"title":"excerpt","audio":"",
		"spans":[[2,60],[6,-1],[8,62],[2,64],[6,-1],[8,65]]})
	var grades: Dictionary = {}
	for index in range(song.notes.size()):
		var accuracy := float([100.0, 40.0, 70.0, 100.0][index])
		grades[song.notes[index].id] = {"accuracy":accuracy, "reason":"late_release",
			"id":song.notes[index].id}
	var section := Review.suggested_section(song, grades)
	check(section == {"from":1,"until":3,"baseline":55.0}, "The weakest adjacent bars should be offered first")
	var excerpt: Chart = song.excerpt(section["from"], section["until"])
	check(excerpt.first_measure == 1 and is_equal_approx(excerpt.backing_at, 4.0)
		and is_equal_approx(excerpt.duration_seconds, 4.0), "The excerpt must keep its original bar numbers and seek in the backing track")
	check(excerpt.notes.size() == 2 and excerpt.notes[0].lane == 1 and excerpt.notes[0].pitch == 62
		and excerpt.rests[0].ticks == 6, "The excerpt must preserve original lanes, pitches, and rests")
	for grade in grades.values():
		grade["accuracy"] = 98.0
	check(Review.suggested_section(song, grades).is_empty(), "A strong run should not require remediation")

func test_local_records() -> void:
	var path := "user://test-delivery-%d.cfg" % Time.get_ticks_usec()
	var records := Records.new(path)
	var first := {"accuracy":83.7, "score":1500, "delivered":11, "combo":9}
	check(records.record("jingle", first)["saved"], "The first full run should be written locally")
	var reloaded := Records.new(path)
	check(reloaded.best_for("jingle") == first and reloaded.best_for("carol").is_empty(),
		"Local records must survive reopening and stay specific to each song")
	var current := {"accuracy":91.2, "score":1480, "delivered":13, "combo":8}
	var report := reloaded.record("jingle", current)
	check(report["last"] == first and report["improved"] == PackedStringArray(["accuracy", "delivered"])
		and report["best"] == {"accuracy":91.2, "score":1500, "delivered":13, "combo":9},
		"Each record should keep its own best and the comparison should use the most recent run")
	DirAccess.remove_absolute(path)

func test_timing_review() -> void:
	var song := fixture()
	var results := {
		0: {"reason": "early_press", "accuracy": 85.0, "errors": {"start": -0.10, "end": 0.015}, "id": 0},
		1: {"reason": "late_release", "accuracy": 59.0, "errors": {"start": 0.01}, "id": 1},
		2: {"reason": "no_input", "accuracy": 0.0, "errors": {}, "id": 2},
		4: {"reason": "early_release", "accuracy": 66.0, "errors": {"start": 0.11, "end": -0.12}, "id": 4}
	}
	check(Review.timing_counts(song, results) == {"start": [1, 1, 1], "end": [1, 1, 1]},
		"Timing review must separate press and release windows, count a late timeout and exclude untouched notes")
	check(Review.main_issue(song, results, {"from": 0, "until": 1})["id"] == 0,
		"The recommended practice instruction must describe an actual note in its own section")

func test_measure_records() -> void:
	var song: Chart = Chart.load_data({"bpm":120,"intro_beats":4,"title":"map","audio":"",
		"spans":[[6,60],[4,62],[6,64],[8,67]]})
	check(Review.section_for_bar(song, 1) == {"from":0,"until":2},
		"Selecting a bar crossed by a held note must include the whole note")
	check(Review.section_for_range(song, 2, 1) == {"from":0,"until":3},
		"A reversed range must preserve the entire held note across its boundary")
	var excerpt: Chart = song.excerpt(2, 3)
	var accuracy := Review.measure_accuracy(excerpt, {0:{"accuracy":95.0}})
	check(accuracy == {2:95.0}, "Practice results must use original song bar numbers")
	check(Review.measure_accuracy(song, {0:{"accuracy":100.0}}).is_empty(),
		"A partially judged measure must not unlock a window")
	var path := "user://test-window-%d.cfg" % Time.get_ticks_usec()
	var records := Records.new(path)
	var full := records.record("jingle", {"accuracy":92.0}, {0:89.9,1:90.0,2:95.0})
	check(full["map"]["lights"] == 2 and full["map"]["stars"] == 1,
		"The exact 90 and 95 percent thresholds should unlock their respective states")
	var drill := records.record_measures("jingle", {1:95.0,2:81.0,3:94.9})
	var reopened := Records.new(path)
	check(drill["lights"] == 1 and drill["stars"] == 1 and reopened.measure_bests("jingle") == {0:89.9,1:95.0,2:95.0,3:94.9}
		and reopened.measure_bests("carol").is_empty() and reopened.best_for("jingle") == {"accuracy":92.0},
		"Practice should only improve its windows, preserving other songs and full-song records")
	DirAccess.remove_absolute(path)

func test_handover() -> void:
	var j := Judge.new(fixture())
	var triggers: Array[int] = []
	j.resolved.connect(func(outcome): triggers.append(outcome["id"]))
	check(j.press(0, 3, 0.0), "Left hold should start")
	check(j.press(1, 7, 2.0), "Next lane should start before left release")
	j.advance(2.101)
	j.release(3, 2.2)
	j.release(7, 2.25)
	check(j.results[0]["reason"] == "late_release" and j.results[0]["grade"] == "bad", "Overhold should miss the chimney")
	check(j.results[1]["grade"] == "perfect", "Previous overhold must not block other lane")
	check(triggers == [0,1], "Late finger-up must not resolve or dispatch twice")
	check(j.press(0, 3, 2.25), "The resolved left lane should accept a new press")
	j.release(3, 2.50)
	check(j.results[2]["grade"] == "perfect", "Next short left note should be playable")

func test_windows() -> void:
	var j := Judge.new(fixture())
	check(j.press(0, 1, 0.0), "First note accepted")
	j.advance(2.100)
	j.release(1, 2.100)
	check(j.results[0]["grade"] == "good", "A 100 ms late release should preserve the delivery")
	check(j.press(1, 2, 2.100), "Late but associated short note accepted")
	j.release(2, 2.150)
	check(j.results[1]["grade"] == "bad" and j.results[1]["reason"] == "short_hold", "50ms input must not succeed on a 250ms note")
	check(is_equal_approx(j.results[1]["at"], 2.25), "Early failure effect waits for the chart end")
	var missed := Judge.new(fixture())
	missed.advance(missed.chart.notes[0].late_press_window + 0.001)
	check(missed.results[0]["grade"] == "miss" and missed.results[0]["at"] == 2.0, "Untouched note should resolve once and preserve visual timing")

func test_score_handover() -> void:
	for first_pad in [0, 1]:
		var j := Judge.new(fixture())
		var next_pad: int = 1 - first_pad
		check(j.pad_focus(0, 0.0, true) == j.chart.notes[0] and j.pad_focus(1, 0.0, true) == j.chart.notes[0],
			"Either score pad should offer the first note")
		check(j.press(first_pad, 3, 0.0, true), "Either hand must be able to start the score")
		check(not j.press(first_pad, 8, 2.0, true), "A pad with a held note must be released before it is reused")
		j.release(8, 2.0)
		check(j.press(next_pad, 7, 2.0, true), "The other hand must be able to start before the held note lifts")
		j.release(3, 2.015)
		j.release(7, 2.25)
		check(j.results[0]["pad"] == first_pad and j.results[1]["pad"] == next_pad
			and j.results[1]["grade"] == "perfect", "Score judgments must follow the physical side even when chart lanes are reversed")
		check(j.press(next_pad, 9, 2.25, true), "A just-released pad can play two consecutive notes")
		j.release(9, 2.50)
		check(not j.press(next_pad, 10, 2.65, true), "Pressing mid-rest must be silent")
		j.release(10, 2.75)
		check(j.press(next_pad, 11, 3.0, true), "The same pad can start again after a rest")
		j.release(11, 4.0)
		check(j.results[4]["grade"] == "perfect" and j.results[4]["pad"] == next_pad,
			"The score should judge the correct pitch and length after a rest")

	var missed := Judge.new(fixture())
	missed.press(1, 3, 0.0, true)
	missed.release(3, 2.0)
	check(missed.press(0, 4, 2.25, true) and missed.contacts[4] == 2,
		"An unplayed note should not consume a hand or steal the closer note")
	missed.rewind(2.0)
	check(missed.press(1, 5, 2.0, true), "Either hand must be able to restart after a rewind")

func test_late_press_grace() -> void:
	var j := Judge.new(fixture())
	j.advance(0.18)
	check(not j.results.has(0) and j.press(0, 11, 0.18), "A slightly late start should still play")
	j.release(11, 2.0)
	check(j.results[0]["grade"] == "okay", "A late start with the right ending should still deliver")
	j.advance(2.18)
	check(j.press(1, 12, 2.18), "The late window should also accept short notes")
	j.release(12, 2.19)
	check(j.results[1]["grade"] == "bad", "Late grace must not turn an immediate lift into a correct hold")

	var short_note := j.chart.notes[2]
	var at := short_note.finish + 0.025
	check(j.chart.rest_at(at) and not j.press(short_note.lane, 13, at),
		"A recovery window must stop when a rest begins")

func test_interrupted_hold() -> void:
	var j := Judge.new(fixture())
	var signals: Array[int] = []
	j.resolved.connect(func(result): signals.append(result["id"]))
	var note := j.chart.notes[0]
	check(j.press(0, 30, note.start), "The original long note should start")
	j.release(30, 0.60)
	j.advance(0.69)
	check(j.awaits_input(note, 0.69) and j.lane_focus(0, 0.69) == note and signals.is_empty(),
		"An interrupted hold must stay playable without issuing a premature result")
	check(j.press(0, 31, 0.70) and j.is_holding(note), "A fresh contact should rejoin the same note outside its launch window")
	j.release(31, note.finish)
	var result: Dictionary = j.results[0]
	check(result["grade"] == "good" and result["reason"] == "interrupted_hold" and is_equal_approx(result["errors"]["gap"], 0.10),
		"The missed part of a successfully recovered note must lower its grade")
	check(signals == [0], "A recovered hold should still resolve exactly once")

	j.rewind(0.0)
	j.press(0, 32, note.start)
	j.release(32, 0.60)
	var cutoff: float = j.interrupted[0]["resume_by"]
	check(not j.press(0, 33, cutoff + 0.001) and j.results[0]["grade"] == "bad"
		and is_equal_approx(j.results[0]["at"], note.finish), "After the window, the original lift should resolve at its existing delivery time")
	j.rewind(0.0)
	j.press(0, 34, note.start)
	j.release(34, 0.60)
	j.press(0, 35, 0.66)
	j.release(35, 0.80)
	check(j.interrupted.is_empty() and not j.press(0, 36, 0.83), "A second interruption must not restart the same note again")

func test_visible_late_input(game) -> void:
	game.start_round("practice")
	game.music.stop()
	var note: Chart.Entry = game.chart.notes[1]
	var at := note.finish + 0.025
	game.track.time = note.start - 0.04
	var incoming: Vector2 = game.track.span_bounds(note)
	game.judge.advance(at)
	game.elapsed = at
	game.track.time = at
	check(game.track.is_retained(note) and game.judge.awaits_input(note, at),
		"An unresolved short box must remain playable even after its original end")
	var bounds: Vector2 = game.track.span_bounds(note)
	check(bounds.x > game.track.HIT and is_equal_approx(bounds.y - bounds.x, game.track.BOX_TAIL_LENGTH),
		"The late box must remain readable as it passes below the line")
	check(bounds.x > incoming.x and bounds.y >= incoming.y, "The box must only move downward as the beat advances")
	screen_touch(game, 31, game.track.pad_rect(note.lane).get_center(), true)
	check(game.judge.is_holding(note), "Pressing the displayed lane must capture the retained box")
	check(game.track.span_bounds(note).is_equal_approx(bounds), "A late press should pick up the visible box without jumping")
	var release_at: float = game.judge.active[note.lane]["release_at"]
	check(release_at > note.finish, "A recovered short note should have time to respond to a touch")
	game.elapsed = release_at
	game.track.time = release_at
	var held: Vector2 = game.track.span_bounds(note)
	check(is_equal_approx(held.y - held.x, game.track.BOX_TAIL_LENGTH), "A short held box must not collapse before a late release")
	check(held.x >= bounds.x and held.y >= bounds.y, "Taking a late note must not move its box back above the line")
	screen_touch(game, 31, game.track.pad_rect(note.lane).get_center(), false)
	check(game.judge.results[note.id]["grade"] == "okay", "Recovering a late box should preserve the delivery")
	check(game.track.departing_bounds(game.track.departing_boxes[note.id]).is_equal_approx(held),
		"A late release should ease out from the box the player saw")

	game.start_round("practice")
	game.music.stop()
	note = game.chart.notes[1]
	var deadline := note.start + note.late_press_window
	game.track.time = deadline
	var last_visible: Vector2 = game.track.span_bounds(note)
	game.track.time = deadline + 0.001
	game.judge.advance(game.track.time)
	check(not game.track.is_retained(note) and game.judge.results[note.id]["grade"] == "miss",
		"The input should expire even when its spent box remains visible")
	var outgoing: Dictionary = game.track.departing_boxes[note.id]
	var passed: Vector2 = game.track.departing_bounds(outgoing)
	check(passed.x >= last_visible.x and passed.y >= last_visible.y and passed.x - last_visible.x < 1.0,
		"A missed box must continue from its previous position at its deadline")
	game.track.time += 0.19
	check(game.track.departing_bounds(outgoing).y > game.track.HIT, "A missed box should drift below the line")
	game.track.time = note.finish + 0.52
	game.track.update_effects(0.0)
	check(game.track.departing_boxes.has(note.id) and game.track.departing_bounds(outgoing).x < game.track.size.y,
		"A missed note must keep moving beyond the old timeout while any part is still on-screen")

func test_early_release_box(game) -> void:
	game.start_round("practice")
	game.music.stop()
	var track = game.track
	var note: Chart.Entry = game.chart.notes[0]
	game.elapsed = note.start
	track.time = game.elapsed
	var pad: Vector2 = track.pad_rect(note.lane).get_center()
	screen_touch(game, 35, pad, true)
	game.elapsed = note.start + note.duration() * 0.25
	track.time = game.elapsed
	var held: Vector2 = track.span_bounds(note)
	screen_touch(game, 35, pad, false)
	check(game.judge.can_resume(note, track.time) and not game.judge.results.has(note.id) and game.melody.held[note.lane] == null,
		"A quick lift should leave the same box waiting and stop its melody immediately")
	check(track.departing_boxes.is_empty() and track.span_bounds(note).is_equal_approx(held),
		"An interrupted note should keep its geometry before the outcome is decided")
	var deadline: float = game.judge.interrupted[note.lane]["resume_by"]
	track.time = deadline + 0.001
	game.judge.advance(track.time)
	check(game.judge.results[note.id]["grade"] == "bad", "An early lift should still report the real timing")
	var box: Dictionary = track.departing_boxes[note.id]
	check(track.departing_bounds(box).is_equal_approx(track.span_bounds(note)),
		"An early outcome must use the same trajectory as the playable box")
	var middle_at := lerpf(game.elapsed, note.finish, 0.5)
	track.time = middle_at
	track.update_effects(0.0)
	var remaining: Vector2 = track.departing_bounds(box)
	check(track.departing_boxes.has(note.id) and remaining.x > held.x and remaining.x < track.HIT and remaining.y >= held.y,
		"The remaining duration should pass the line at the original beat")
	track.time = note.finish + 0.10
	track.update_effects(0.0)
	check(track.departing_boxes.has(note.id) and track.departing_bounds(box).x > track.HIT,
		"The entire box should exit below the line without cutting off at note end")
	track.time = note.finish + (track.size.y - track.HIT) / track.BOX_EXIT_SPEED + 0.002
	track.update_effects(0.0)
	check(not track.departing_boxes.has(note.id), "A finished box should be removed after its tail leaves the viewport")

	game.start_round("practice")
	game.music.stop()
	note = game.chart.notes[0]
	game.elapsed = note.start
	track.time = game.elapsed
	screen_touch(game, 36, pad, true)
	check(track.bursts.size() == 1 and track.bursts[0]["press"] and track.bursts[0]["rank"] == 4,
		"An on-beat press should answer with the bright burst at once")
	track.update_effects(1.0)
	check(track.bursts.is_empty() and is_equal_approx(track.pad_push[note.lane], 0.55),
		"The burst should end while the held pad stays sunk")
	game.elapsed = note.start + 0.60
	track.time = game.elapsed
	screen_touch(game, 36, pad, false)
	game.elapsed += 0.10
	track.time = game.elapsed
	screen_touch(game, 37, pad, true)
	check(game.melody.held[note.lane] == note and game.queued.is_empty(),
		"The same pitch should resume without dispatching a gift before the final finger-up")
	game.elapsed = note.finish
	track.time = game.elapsed
	screen_touch(game, 37, pad, false)
	game.run_delivery_queue()
	check(track.gifts.size() == 1 and track.departing_boxes.has(note.id),
		"A recovered hold should launch one gift and ease the box away")

func test_judgment_grades() -> void:
	var names := ["perfect", "great", "good", "okay", "bad"]
	var offsets := [0.050, 0.075, 0.110, 0.230, 0.247]
	var cutoffs := [95.0, 90.0, 80.0, 60.0, 59.9]
	for i in range(names.size()):
		var j := Judge.new(fixture())
		j.press(0, 11, 0.0)
		j.release(11, 2.0 - offsets[i])
		check(j.results[0]["grade"] == names[i], "Release offset should map to %s" % names[i])
		check(Grades.for_accuracy(cutoffs[i]) == names[i], "The exact grade threshold should match %s" % names[i])
		check(Grades.delivered(names[i]) == (i < names.size() - 1), "Delivery counts must match the grade")
		if i == 0:
			check(j.results[0]["accuracy"] < 100.0, "A slightly early release should still receive the highest grade")
			check(j.song_accuracy() > 24.0 and j.song_accuracy() < 25.0,
				"The overall percentage counts unplayed notes as zero without a combo bonus")

func test_precision_bonus() -> void:
	var review = preload("res://modes/shared/beat_review.gd")
	check(review.question_count(100) == 1 and review.question_count(59) == 3, "Perfect runs still need a full question")
	check(review.amount(100,39,25) == 25 and review.amount(100,90,25) == 125, "Review cannot erase poor play")
	check(review.bonus([[2,0,1,0,900,1800,2700]]) == 15 and review.bonus([[2,0,0,0,750,1500,2250]]) == 25, "Performance timing and retries determine credit")
	var drill = preload("res://modes/shared/review_drill.gd")
	check(not drill.valid_play(-4,0,[]) and not drill.valid_play(-4,0,[0,750,800,1550]),"Silence or playing through a rest must fail")
	check(drill.valid_play(-4,0,[0,750,2250,3000]),"Both notes around a two-beat rest are required")
	var q = review.new()
	root.add_child(q)
	q.begin(100,-4)
	SolveReview.tick(q,6)
	q.start_performance(true)
	q.tick_play(3500)
	check(q.answers.is_empty() and q.phase==review.Phase.READY,"A demonstration is never a submission")
	SolveReview.solve(q,check)
	for task in [drill.Kind.SYMBOL,drill.Kind.WRITE,drill.Kind.V,drill.Kind.TYPE]:
		for length in drill.LENGTHS:
			for signum in [-1,1]:
				if task==drill.Kind.V and signum<0: continue
				q = review.new()
				root.add_child(q)
				q.questions = [2,length*signum]
				q.kinds = [drill.Kind.PLAY,task]
				q.next_question()
				SolveReview.solve(q,check)
	q = review.new()
	root.add_child(q)
	q.begin(100,-4)
	SolveReview.tick(q,6)
	q.submit()
	q.play_event(true,4,0)
	q.play_event(false,4,750)
	q.play_event(true,5,1100)
	check(q.phase==review.Phase.RETRY and q.answers.is_empty(),"Extra input during a rest fails")
	q.queue_free()
	check(GiftWallet.precision_percent([900, 900, 1000], 3) == 200, "All precise deliveries earn triple gifts")
	check(GiftWallet.precision_percent([700, 900], 2) == 50, "Only the precise hit at 80 percent earns an extra share")
	check(GiftWallet.precision_percent([0, 0], 0) == 0, "Misses cannot generate gifts")
	var song := fixture()
	var progress := Progress.new(song)
	var results := {0: {"grade": "perfect", "accuracy": 100.0}, 1: {"grade": "great", "accuracy": 90.0}}
	progress.update(results)
	check(progress.score == 570, "Sustained accuracy triples great and perfect points")
	results[2] = {"grade": "miss", "accuracy": 0.0}
	progress.update(results)
	check(progress.score == 570, "A later miss cannot remove points already earned")
	results[4] = {"grade": "perfect", "accuracy": 100.0}
	progress.update(results)
	check(progress.score == 695, "A lucky hit at 72.5 percent earns only a small bonus")
	var rebuilt := Progress.new(song)
	rebuilt.update(results)
	check(rebuilt.score == progress.score, "Replaying judgments must preserve the precision bonus")
	var fast: Chart = Chart.load_song("res://assets/audio/bells.json", 3.0)
	var short_note := fast.notes[0]
	check(Judge.timing_accuracy(short_note, 0.017) == 100.0, "Keep one frame of input tolerance")
	check(Judge.timing_accuracy(short_note, 0.10) < 60.0, "100 ms at triple tempo must not score like an accurate tap")

func test_fever() -> void:
	var spans: Array = []
	for i in range(28):
		spans.append([2, 60])
	spans.append([2, -1])
	for i in range(28):
		spans.append([2, 60])
	var song: Chart = Chart.load_data({"bpm":120, "intro_beats":4, "title":"fixture", "audio":"", "spans":spans})
	var progress := Progress.new(song)
	var results: Dictionary = {}
	results[1] = {"grade":"good"}
	progress.update(results)
	check(progress.combo == 0, "A release out of chart order must wait for the preceding note")
	for i in range(8):
		results[i] = {"grade":"good"}
	progress.update(results)
	check(progress.combo == 8 and progress.sleigh_tier == 1 and progress.score == 578 and progress.charge == 17,
		"The eighth success should upgrade the sleigh, increase score and charge faster")
	for i in range(8, 27):
		results[i] = {"grade":"good"}
	progress.update(results)
	check(progress.combo == 27 and progress.charge == 98 and progress.score == 2454 and not progress.fever_active(13.5),
		"A long streak should build the meter and points before fever starts")
	results[27] = {"grade":"good", "at":14.0}
	progress.update(results)
	check(progress.combo == 29 and progress.sleigh_tier == 2 and progress.score == 2664 and progress.gauge(14.0) == 1.0,
		"Filling the gauge should immediately double the triggering delivery")
	check(progress.fever_start == 14.0 and progress.fever_end == 16.5,
		"Fever should last four played beats and pause its countdown through the rest")
	check(progress.gauge(14.25) == 1.0 and is_equal_approx(progress.gauge(15.0), 0.75),
		"The active gauge should drain only during the four played beats")
	check(not progress.fever_note(song.notes[26]) and progress.fever_note(song.notes[31]),
		"Only the triggering delivery and the notes ending inside fever should be doubled")
	for i in range(28, 32):
		results[song.notes[i].id] = {"grade":"perfect"}
	progress.update(results)
	check(progress.combo == 37 and progress.score == 3864, "Fever should double the accumulated combo bonus and combo increment")
	var rebuilt := Progress.new(song)
	rebuilt.update(results)
	check(rebuilt.combo == progress.combo and rebuilt.score == progress.score and rebuilt.fever_start == progress.fever_start,
		"Rebuilding after a pause must preserve the same score and fever window")
	for entry in song.notes.slice(32):
		results[entry.id] = {"grade":"great"}
	progress.update(results)
	check(progress.combo == 61 and progress.fever_start == 14.0 and progress.gauge(16.5) == 0.0,
		"Rests preserve a streak and fever must not activate a second time")
	results.clear()
	results[0] = {"grade":"great"}
	results[1] = {"grade":"okay"}
	var reset := Progress.new(song)
	reset.update(results)
	check(reset.combo == 0 and reset.score == 130 and reset.charge == 3,
		"A rim delivery earns points and ends the combo while preserving the charge")

func test_rest_and_rewind() -> void:
	var j := Judge.new(fixture())
	j.press(0, 1, 0.0)
	j.release(1, 2.0)
	j.advance(2.41)
	check(not j.press(1, 3, 2.93), "A press inside the rest cannot be buffered into the next note")
	j.advance(3.0)
	j.release(3, 3.01)
	check(j.press(1, 4, 3.02), "Fresh press after the rest should be accepted")
	j.release(4,4.0)
	check(j.results[4]["grade"] == "perfect", "Rest re-entry should be playable")
	j.rewind(2.0)
	check(j.results.has(0) and not j.results.has(1) and not j.results.has(4), "Replay should preserve earlier results and remove results from replayed bar")
	check(j.contacts.is_empty() and j.active.is_empty(), "Replay should clear old touches")
	check(j.press(1, 3, 2.0), "Replay can reuse the finger id")

func test_chart() -> void:
	for name in ["practice"] + Game.HOME_SONGS:
		var song: Chart = Chart.load_song("res://assets/audio/%s.json" % name)
		var data: Dictionary = JSON.parse_string(FileAccess.get_file_as_string("res://assets/audio/%s.json" % name))
		if name == "jingle":
			check(song.duration_seconds > 60.0, "Jingle Bells should have more than a minute of playable notes and rests")
		elif name == "carol":
			check(song.duration_seconds >= 30.0 and song.duration_seconds <= 45.0, "Deck the Halls should retain its planned length")
		check(song.beats_per_measure == int(data.get("meter", [4, 4])[0]) and song.beat_unit == 4, "The meter shown in the briefing must match the chart")
		check((GiftWallet.level_of(name) >= 4) == song.has_harmony, "Only ★4 and ★5 songs ask for both hands at once")
		var tone := load(song.melody_sample) as AudioStream
		check(tone != null, "Every song must have a player-controlled lead instrument")
		var recording := load(song.song_audio) as AudioStream
		check(recording != null and recording.get_length() > song.intro_seconds + song.duration_seconds, "Recording should cover intro and chart")
		var line := song.entries.filter(func(entry): return not entry.extra)
		for i in range(1, line.size()):
			check(is_equal_approx(line[i - 1].finish, line[i].start), "Every adjacent melody entry must share its beat boundary")
		for i in range(1, song.entries.size()):
			check(song.entries[i].id == i and song.entries[i - 1].start <= song.entries[i].start, "Entries are numbered in time order")
		if not song.has_harmony:
			for i in range(1, song.notes.size()):
				check(song.notes[i - 1].lane != song.notes[i].lane,"Notes should alternate left and right")
		if tone != null:
			for note in song.notes:
				var ratio := pow(2.0, (note.pitch - 60) / 12.0)
				check(tone.get_length() / ratio > note.duration() + note.press_window, "Each instrument sample should cover the full note")
		check(song.rests.size() >= 1, "The carol should include a rest")
		for percent in GiftWallet.SPEED_BONUS:
			test_speed(name, percent / 100.0, song, tone)
	var jingle: Chart = Chart.load_song("res://assets/audio/jingle.json")
	check(jingle.title == "징글벨" and jingle.notes.back().ticks == 8, "Jingle Bells should end with a four-beat hold")

# A song at another speed keeps its notes, and a player on the beat still gets every note perfect.
func test_speed(name: String, speed: float, own: Chart, tone: AudioStream) -> void:
	var fast: Chart = Chart.load_song("res://assets/audio/%s.json" % name, speed)
	var what := "%s at x%s" % [name, speed]
	check(fast.notes.size() == own.notes.size() and is_equal_approx(fast.duration_seconds * speed, own.duration_seconds)
		and is_equal_approx(fast.backing_at * speed, own.backing_at), "%s: same notes in less time" % what)
	var clip = fast.excerpt(1, 2)
	check(is_equal_approx(clip.speed, speed) and is_equal_approx(clip.beat_seconds, fast.beat_seconds), "%s: a practice section keeps the speed" % what)
	var events: Array = []
	for note in fast.notes:
		check(tone.get_length() / pow(2.0, (note.pitch - 60) / 12.0) / speed > note.duration() + note.press_window, "%s: the lead covers note %d" % [what, note.id])
		events.append([note.start, 1, note])
		events.append([note.finish, 0, note])
	events.sort_custom(func(a, b): return a[0] < b[0] - 0.00001 or (absf(a[0] - b[0]) <= 0.00001 and a[1] < b[1]))
	var judge := Judge.new(fast)
	for event in events:
		judge.advance(event[0])
		if event[1] == 1:
			judge.press(event[2].lane, event[2].id, event[0])
		else:
			judge.release(event[2].id, event[0])
	judge.advance(fast.duration_seconds + 1.0)
	check(judge.results.size() == fast.notes.size() and judge.results.values().all(func(result): return result["grade"] == "perfect"),
		"%s: playing on the beat is perfect" % what)
	var progress := Progress.new(fast)
	progress.update(judge.results)
	check(progress.score > 0 and progress.score == floori(progress.raw_score / speed), "%s: earn time-scaled points" % what)
	# A finger is seen up to a frame late. That must never turn into a missed note, whatever the speed.
	for note in fast.notes:
		if note.silence_at - note.finish > 0.001 or note.silence_at == INF:
			check(note.late_press_window >= 0.018, "%s: a press one frame late still counts for note %d (%.3f)" % [what, note.id, note.late_press_window])

# The menu's speed and page choices, then the song clock against the recording at the fastest speed.
func test_speed_choice(game) -> void:
	game.show_menu()
	game.set_home_page(1)
	check(game.home_songs["bells"]["card"].is_visible_in_tree() and not game.home_songs["silent"]["card"].is_visible_in_tree(),
		"The second page shows the harder songs")
	game.set_speed_preference(300)
	check(game.shown_page() == 1 and game.speed_buttons[-1].button_pressed, "Choosing a speed keeps the page")
	check(game.home_songs["rush"]["sub"].text.ends_with("33%"), "Speed card shows the time share")
	check(game.record_key("rush") == "rush@300" and game.record_key("practice") == "practice", "Each speed keeps its own records")
	game.request_start("rush")
	await process_frame
	check(not game.run_id.is_empty(), "Speed play opens a scaled run")
	check(is_equal_approx(game.music.pitch_scale, 3.0) and is_equal_approx(game.chart.beat_seconds, 60.0 / 336.0), "The recording and chart speed up together")
	await create_timer(0.5).timeout
	var from: float = game.elapsed
	var started := Time.get_ticks_usec()
	await create_timer(1.5).timeout
	var ratio: float = (game.elapsed - from) / ((Time.get_ticks_usec() - started) / 1000000.0)
	check(absf(ratio - 1.0) < 0.08, "The song clock runs in real seconds at any speed: %s" % ratio)
	check(absf(game.music.get_playback_position() / 3.0 - game.chart.intro_seconds - game.elapsed) < 0.15, "The clock follows the recording")
	game.show_menu()
	game.set_speed_preference(100)
	game.set_home_page(0)

# Chords (both hands at once) and holds under the other hand's notes.
func test_two_hands() -> void:
	var song: Chart = Chart.load_data({"bpm":120, "intro_beats":4, "title":"fixture", "audio":"",
		"spans":[[4,64,1],[4,62,1],[8,60]], "extra":[[0,6,48,0]]})
	check(song.has_harmony and song.notes.size() == 4 and song.notes[0].extra and song.notes[0].lane == 0
		and song.notes[1].lane == 1 and song.notes[3].lane == 0, "Pinned hands and extra notes keep their sides, ordered by time")
	var j := Judge.new(song)
	check(j.press(0, 1, 0.0) and j.press(1, 2, 0.01), "Both hands can start a chord together")
	j.release(2, 1.0)
	check(j.press(1, 3, 1.0), "The right hand plays on while the left still holds")
	j.release(1, 1.5)
	j.release(3, 2.0)
	check(j.results.size() == 3 and j.results.values().all(func(result): return result["grade"] == "perfect"),
		"A hold under the other hand's notes is judged on its own")
	var score := Judge.new(song)
	check(score.press(1, 4, 0.0, true) and score.press(0, 5, 0.0, true) and score.contacts[4] != score.contacts[5],
		"In score mode the second hand takes the other chord tone")
	# Back-to-back notes in one hand: lifting a frame after the boundary and pressing again is not "late".
	var right: Array = song.notes.filter(func(note): return note.lane == 1)
	var hand := Judge.new(song)
	var boundary: float = right[0].finish
	check(right[1].start == boundary and hand.press(1, 6, right[0].start), "The right hand starts a legato pair")
	hand.advance(boundary + 0.03)
	hand.release(6, boundary + 0.03)
	check(hand.press(1, 7, boundary + 0.035), "The same hand presses the next note right after lifting")
	hand.advance(right[1].finish)
	hand.release(7, right[1].finish)
	check(hand.results.has(right[0].id) and hand.results[right[0].id]["grade"] == "perfect"
		and hand.results[right[1].id]["grade"] == "perfect",
		"A handover lift 30 ms after a back-to-back boundary keeps both notes perfect: %s" % [hand.results.values().map(func(r): return r["grade"] + "/" + r["reason"])])
	var clip = song.excerpt(0, 1)
	check(clip.has_harmony and clip.notes.size() == 3 and clip.notes[0].lane == 0 and clip.notes[0].ticks == 6,
		"A practice section keeps its chord tones and holds")
	check(not song.excerpt(1, 2).has_harmony, "A section without added notes plays as a plain line")
	var rush: Chart = Chart.load_song("res://assets/audio/rush.json")
	var chords := 0
	var holds := 0
	for note in rush.notes:
		if note.extra and note.ticks >= 6:
			holds += 1
		elif note.extra:
			chords += 1
	check(chords >= 20 and holds >= 5, "The hardest song mixes chords with holds under the melody")

func test_player_melody(game) -> void:
	game.music.stop()
	var first: Chart.Entry = game.chart.notes[0]
	var second: Chart.Entry = game.chart.notes[1]
	var third: Chart.Entry = game.chart.notes[2]
	var melody = game.melody
	game.elapsed = first.start
	game.press_pad(1, 21)
	check(melody.held == [null, null], "A wrong-lane press must be silent")
	game.press_pad(0, 20)
	check(melody.held[0] == first and melody.voices[0].playing, "A right-lane press should play the first note")
	check(is_equal_approx(melody.voices[0].pitch_scale, pow(2.0, 4.0 / 12.0)), "The first note should sound at the chart's E pitch")
	var full_volume: float = melody.voices[0].volume_db
	game.elapsed = first.start + 0.1
	game.end_contact(20)
	check(melody.held[0] == null and melody.releases[0] != null, "An early lift should end the note immediately with a short fade")

	game.elapsed = second.start
	game.press_pad(1, 22)
	game.elapsed = third.start - 0.09
	game.press_pad(0, 23)
	check(melody.held == [third, second], "A new input should work while the previous lane is held")
	check(melody.voices[0].volume_db < full_volume, "An early press should sound softer than a well-timed press")
	melody.advance(second.finish)
	check(melody.held == [third, null], "A prolonged hold must stop sounding at the note's boundary")
	game.judge.advance(second.release_deadline(second.finish) + 0.01)
	game.elapsed = second.release_deadline(second.finish) + 0.02
	game.end_contact(22)
	check(melody.held[0] == third, "An expired contact must not silence an overlapping melody note")

	game.pause_game()
	check(melody.held == [null, null] and not melody.voices[0].playing and not melody.voices[1].playing, "Pausing must stop all melody voices")
	game.start_round("jingle")
	game.music.stop()
	var rest: Chart.Entry = game.chart.rests[0]
	game.elapsed = rest.start + rest.duration() * 0.5
	game.judge.advance(game.elapsed)
	game.press_pad(0, 24)
	game.press_pad(1, 25)
	game.press_at(Vector2(360.0, 1220.0), 26)
	check(not game.pad_contacts.has(26), "The gap between the two controls has no action")
	check(game.melody.held == [null, null], "Rests and missed notes should never trigger the melody")
	for name in ["carol", "practice"]:
		game.start_round(name)
		game.music.stop()
		var note: Chart.Entry = game.chart.notes[0]
		game.elapsed = note.start
		game.press_pad(note.lane, 27)
		check(game.melody.held[note.lane] == note and is_equal_approx(
			game.melody.voices[note.lane].pitch_scale, pow(2.0, (note.pitch - 60) / 12.0)),
			"All song buttons must trigger the pitch from their own score")

func test_vibration_levels() -> void:
	var path := ProjectSettings.globalize_path(Feel.SETTINGS)
	var saved := FileAccess.get_file_as_bytes(path) if FileAccess.file_exists(path) else PackedByteArray()
	var existed := FileAccess.file_exists(path)
	var haptics := Feel.Haptics.new()
	haptics.enabled = true
	haptics.strong = false
	var labels: Array[String] = [haptics.label()]
	for i in range(3):
		haptics.next_level()
		labels.append(haptics.label())
	check(" ".join(labels) == "진동 켬 진동 세게 진동 끔 진동 켬", "The vibration button should go on, strong, off and round again: %s" % str(labels))
	if existed:
		var file := FileAccess.open(path, FileAccess.WRITE)
		file.store_buffer(saved)
	else:
		DirAccess.remove_absolute(path)

func test_long_village(game) -> void:
	var village = game.village
	var first: Chart.Entry = game.chart.notes[0]
	var last: Chart.Entry = game.chart.notes.back()
	check(village.houses.has(first.id) and not village.houses.has(last.id), "A long song should build only the approaching houses")
	check(village.shapes.size() < game.chart.notes.size(), "Houses of one shape should share the shape")
	village.mark_landing(first.id, "perfect")
	for id in village.houses:
		if id != first.id:
			check(village.houses[id]["window"] != village.houses[first.id]["window"], "Houses sharing a shape must keep their own window light")
			break
	village.update_time(last.finish, last.id)
	check(village.houses.has(last.id) and not village.houses.has(first.id), "The distant houses should become available when the song reaches them")
	check(village.houses[last.id]["node"].is_visible_in_tree(), "Approaching houses must actually be visible")
	village.update_time(first.finish, first.id)
	var window: StandardMaterial3D = village.houses[first.id]["window"]
	check(is_equal_approx(window.emission_energy_multiplier, 0.95), "A re-created house should remember its delivery grade")
	village.reset_lights({})
	check(window.emission_energy_multiplier < 0.95, "Rewinding should clear the delivery grades being replayed")

func screen_touch(game, contact: int, where: Vector2, pressed: bool, canceled := false) -> void:
	var event := InputEventScreenTouch.new()
	event.index = contact
	event.position = where
	event.pressed = pressed
	event.canceled = canceled
	game._input(event)

func test_touch_area(game) -> void:
	game.music.stop()
	game.elapsed = game.chart.notes[0].start
	screen_touch(game, 8, Vector2(80, 520), true)
	check(not game.judge.contacts.has(8), "A finger above the playable area must not trigger a note")
	var left: Rect2 = game.track.pad_rect(0)
	screen_touch(game, 9, Vector2(left.end.x + 5.0, left.get_center().y), true)
	check(not game.pad_contacts.has(9), "The gap between two pads must not trigger either control")
	screen_touch(game, 4, Vector2(80, 650), true)
	check(game.judge.active.has(0), "Touching the left lane above the old hit zone must now work")
	game.elapsed = game.chart.notes[0].finish
	screen_touch(game, 5, Vector2(680, 1210), true)
	check(game.judge.active.has(0) and game.judge.active.has(1), "Two thumbs should work independently during handover")
	screen_touch(game, 4, Vector2(80, 380), false)
	check(game.judge.results[0]["grade"] == "perfect" and game.judge.active.has(1),
		"Lifting a finger after drifting away must still release its original note")
	game.run_delivery_queue()
	check(game.track.gifts.size() == 1, "A successful lift should release exactly one gift")
	if game.track.gifts.is_empty():
		return
	var gift: Dictionary = game.track.gifts.front()
	game.track.time = gift["start"] + gift["duration"]
	game.village.update_time(game.track.time, 1)
	var target: Vector2 = game.village.target_point(0, "perfect", game.track.size)
	var landings: Array = game.track.advance_gifts()
	check(landings.size() == 1 and gift["landing"].is_equal_approx(target),
		"The gift must land at the moving chimney of the house that received it")
	check(game.track.gift_position(gift["origin"], target, -16.0, 1.0).is_equal_approx(target),
		"The visible path must end at exactly the same chimney")
	check(game.track.gift_width(0.78, 4, true) > 3.0 * game.track.gift_width(0.0, 4, false),
		"A gift should visibly grow during its flight")
	game.elapsed = game.chart.notes[2].start
	screen_touch(game, 6, Vector2(80, 1210), true)
	screen_touch(game, 5, Vector2(80, 1210), false, true)
	check(game.judge.results[1]["reason"] == "canceled" and game.judge.active.has(0) and game.state == game.Run.PLAYING,
		"Canceling one finger must neither pause nor release the other finger")

func test_last_delivery(game) -> void:
	game.start_round("practice")
	game.music.stop()
	var last: Chart.Entry = game.chart.notes.back()
	game.elapsed = last.start
	game.judge.advance(last.start)
	game.press_pad(last.lane, 42)
	game.elapsed = last.finish
	game.end_contact(42)
	game.backing_finished = true
	game._process(1.1)
	check(game.state == game.Run.PLAYING and game.delivered == 1 and game.track.gifts.size() == 1,
		"The final gift must land, score, and remain visible after the backing track ends")
	game._process(0.56)
	check(game.state == game.Run.REVIEW and not game.intermission.visible, "Review blocks results")
	SolveReview.solve(game.quiz, check, true)
	check(game.state == game.Run.COMPLETE and game.result_art.visible and game.track.result_rank >= 0,
		"Animated results should appear after the last landing is visible")

func test_touch_menu_and_side_pads(game) -> void:
	check(game.menu.visible and not game.score_button.visible and not game.vibration_button.visible,
		"The first screen should leave the game toolbar out of the way")
	game.guide_button.pressed.emit()
	check(game.guide.visible and not game.menu.visible and game.guide_close.has_focus(),
		"The touch guide should open with an obvious exit")
	game.guide_close.pressed.emit()
	check(game.menu.visible and not game.guide.visible and game.guide_button.has_focus(),
		"Returning from the guide should restore song selection")
	game.home_tabs[1].pressed.emit()
	game.home_songs["jingle"]["card"].pressed.emit()
	check(game.map_panel.visible and game.map_song == "jingle" and not game.menu.visible,
		"The home practice tab should open the selected song's measures directly")
	game.close_route_map()
	check(game.menu.visible and game.home_practice and game.home_tabs[1].button_pressed,
		"Returning from practice should keep the selected tab")
	game.home_tabs[0].pressed.emit()
	game.home_songs["practice"]["card"].pressed.emit()
	check(game.state == game.Run.BRIEFING and game.briefing_song == "practice" and not game.score_button.visible,
		"The practice card should start at the song briefing")
	game.start_button.pressed.emit()
	game.music.stop()
	game.elapsed = game.chart.notes[0].start
	game.side_touch([0, "press"])
	game.elapsed = game.chart.notes[0].finish
	game.side_touch([1, "press"])
	check(game.judge.active.has(0) and game.judge.active.has(1),
		"Landscape side touches should hold either note independently")
	game.side_touch([0, "release"])
	game.side_touch([1, "cancel"])
	check(game.judge.results[0]["grade"] == "perfect" and game.judge.results[1]["reason"] == "canceled"
		and game.pad_contacts.is_empty(), "Side release and cancellation should resolve their own contacts")
	game.pause_game()
	game.side_touch([0, "press"])
	check(game.pad_contacts.is_empty(), "Side touches must not be accepted while paused")

func test_play_hierarchy(game) -> void:
	game.start_round("practice")
	game.music.stop()
	var note: Chart.Entry = game.chart.notes[0]
	var right: Chart.Entry = game.chart.notes[1]
	var track: Track = game.track
	check(track.pad_rect(0).size.y >= 164.0, "The main touch target must have space for a full-size note and its V marks")
	track.time = note.start - 0.06
	check(game.judge.awaits_input(note, track.time) and track.action_for_pad(note, false) == Track.PadAction.UPCOMING,
		"The early input window must not show the press-now cue before the beat")
	check(track.COUNT_CENTER - 74.0 > track.HIT and track.COUNT_CENTER + 74.0 < track.PAD_TOP,
		"The countdown should stay clear of the note road and touch pads")
	game.elapsed = note.start
	track.time = game.elapsed
	check(track.action_for_pad(note, false) == Track.PadAction.READY, "A playable note should expose the press action")
	game.press_pad(note.lane, 41)
	check(track.action_for_pad(note, false) == Track.PadAction.HELD, "A held note should have its own action state")
	game.elapsed = note.finish - 0.04
	track.time = game.elapsed
	check(track.action_for_pad(note, false) == Track.PadAction.RELEASE, "The next action near the tail should be to release")
	var ending := track.span_bounds(note)
	game.elapsed = note.finish
	track.time = game.elapsed
	var at_line := track.span_bounds(note)
	check(at_line.x == track.HIT and at_line.x >= ending.x and at_line.y >= ending.y,
		"The tail must meet the line without either edge moving up")
	game.end_contact(41)
	check(track.departing_bounds(track.departing_boxes[note.id]) == at_line,
		"Releasing exactly on the line must use the same coordinates")
	track.time = right.start
	var short_bounds := track.span_bounds(right)
	check(short_bounds.y - short_bounds.x >= 55.0, "A half-beat box at the hit line must have room for a readable caption")
	var fresh: Chart.Entry = game.chart.notes[2]
	track.time = fresh.start + 0.02
	var focus: Array[Chart.Entry] = [fresh, right]
	var primary := track.primary_pad(focus)
	check(primary == fresh.lane and track.action_for_pad(fresh, false, primary) == Track.PadAction.READY
		and track.action_for_pad(right, false, primary) == Track.PadAction.LATE,
		"When input windows overlap, the current beat should lead and the older note should offer late recovery")
	var rest: Chart.Entry = game.chart.rests[0]
	track.time = rest.start + rest.duration() * 0.5
	check(game.chart.rest_entry_at(track.time) == rest and track.action_for_pad(null, true) == Track.PadAction.REST,
		"The shared rest display must know which rest and its actual duration")

func test_box_spacing(game) -> void:
	for song in ["practice", "jingle", "carol"]:
		game.start_round(song)
		game.music.stop()
		var track: Track = game.track
		var entries: Array = game.chart.entries
		for i in range(1, entries.size()):
			var previous: Chart.Entry = entries[i - 1]
			var next: Chart.Entry = entries[i]
			track.time = next.start - track.LOOK_AHEAD * game.chart.beat_seconds
			var horizon := track.span_bounds(next)
			check(is_equal_approx(horizon.x, horizon.y), "An entering box must start at its visible chart edge")
			for offset in [-8.0, -7.5, -5.3, -3.0, -1.0, -0.2, 0.0, 0.06, 0.42]:
				track.time = next.start + offset * game.chart.beat_seconds
				var first := track.span_bounds(previous)
				var second := track.span_bounds(next)
				if first.y - first.x < 0.8 or second.y - second.x < 0.8:
					continue
				check(first.x >= second.y - 0.001,
					"Adjacent notes and rests must not overlap in %s at entry %d" % [song, i])
				var first_box := track.box_points(previous, first)
				var second_box := track.box_points(next, second)
				check(first_box[0].y > second_box[3].y, "The colored outlines need a visible boundary")

func test_desktop_score_controls(game) -> void:
	for pair in [[KEY_A, KEY_S], [KEY_LEFT, KEY_RIGHT], [KEY_CTRL, KEY_SPACE], [KEY_A, KEY_D]]:
		game.score_visible = true
		game.start_round("practice")
		game.music.stop()
		check(game.score.visible and game.track.score_mode and game.score.size.y == game.score.ROW_HEIGHT * 2,
			"Starting with score mode must show two rows instead of the lanes")
		game.elapsed = game.chart.notes[0].start
		desktop_key(game, pair[1], true)
		check(game.melody.held[0] == game.chart.notes[0], "Every right key must be able to start the score using the first pitch")
		game.elapsed = game.chart.notes[0].finish
		desktop_key(game, pair[0], true)
		desktop_key(game, pair[1], false)
		check(game.melody.held[1] == game.chart.notes[1] and game.melody.held[0] == null,
			"Every left key must start the following note while the right key releases")
		game.elapsed = game.chart.notes[1].finish
		desktop_key(game, pair[0], false)
		check(game.judge.results[1]["grade"] == "perfect" and game.song_progress.combo == 2
			and game.track.combo_flash > 0.0, "Keyboard releases must update judgment and the current combo")
		desktop_key(game, pair[0], true)
		check(game.melody.held[0] == game.chart.notes[2], "Score mode can play the next pitch by pressing the same key again")
	game.score_visible = false
	game.start_round("practice")
	game.music.stop()

func desktop_key(game, key: Key, pressed: bool) -> void:
	var event := InputEventKey.new()
	event.physical_keycode = key
	event.pressed = pressed
	game._input(event)

func test_excerpt_scene(game) -> void:
	game.start_round("carol")
	game.music.stop()
	for note in game.chart.notes:
		var low: bool = note.tick >= 24 and note.tick < 40
		game.judge.results[note.id] = {"accuracy":45.0 if low else 100.0, "grade":"bad" if low else "perfect",
			"reason":"short_hold" if low else "aligned", "id":note.id}
	game.song_progress.update(game.judge.results)
	# Result numbers count up when effects are on; the check reads their final values.
	preload("res://modes/shared/motion.gd").reduced = true
	game.complete_round()
	SolveReview.solve(game.quiz, check)
	preload("res://tests/delivery_arrival.gd").run(game, check)
	var best: Dictionary = game.records.best_for("carol").duplicate()
	check(game.section_button.visible and game.section_button.text == "4~5마디 연습" and not best.is_empty(),
		"The full result must expose its weaker bars and record the completed song")
	var tiles: int = game.metric_values.reduce(func(total, value): return total + int(value.text), 0)
	check(game.result_metrics.visible and game.metric_values.size() == 4 and tiles == game.chart.notes.size()
		and game.practice_hint.text.begins_with("다음 목표") and not game.timing_review.visible
		and not game.result_map_button.visible and not game.effects_button.visible,
		"The result shows four grade tiles that add up to every note, and one next goal")
	game.section_button.pressed.emit()
	check(game.state == game.Run.COUNT_IN and not game.music.playing and game.chart.first_measure == 3
		and game.count_label.text == "4", "A suggested section starts with a fresh count and its original bar number")
	for note in game.chart.notes:
		game.judge.results[note.id] = {"accuracy":100.0,"grade":"perfect","reason":"aligned","id":note.id}
	game.complete_round()
	SolveReview.solve(game.quiz, check)
	check(game.intermission_record.text.contains("45.0% → 100.0%") and game.records.best_for("carol") == best,
		"Section results compare with the original segment without changing the full-song records")
	game.replay_button.pressed.emit()
	check(game.active_section.is_empty() and game.chart.first_measure == 0 and game.music.playing,
		"The result replay should enter the full song directly through its normal count-in")
	game.show_briefing("carol")
	check(game.briefing_record.visible and game.briefing_record.text.contains("최고기록"),
		"The song briefing should display previously recorded bests")
	game.briefing_map_button.pressed.emit()
	check(game.map_panel.visible and not game.briefing_panel.visible
		and game.route_view.grid.get_child_count() == 17, "The briefing should open the song's whole route")
	game.route_view.grid.get_child(10).pressed.emit()
	game.route_view.grid.get_child(7).pressed.emit()
	check(game.map_start.text == "8~11마디 연습" and game.route_view.grid.get_child(8).button_pressed,
		"Selecting endpoints in reverse should highlight all measures in the playable range")
	game.map_start.pressed.emit()
	check(game.state == game.Run.COUNT_IN and game.chart.first_measure == 7
		and game.chart.measure_count() == 4, "The selected range should play through all four requested measures")
	for note in game.chart.notes:
		game.judge.results[note.id] = {"accuracy":100.0,"grade":"perfect","reason":"aligned","id":note.id}
	game.complete_round()
	SolveReview.solve(game.quiz, check)
	var saved: Dictionary = game.records.measure_bests("carol")
	check(saved.has(7) and saved.has(8) and saved.has(9) and saved.has(10)
		and game.records.best_for("carol") == best, "Range practice must update each original measure's record")
	game.result_map_button.pressed.emit()
	check(game.route_view.selection == {"from":7,"until":11} and game.route_view.grid.get_child(9).button_pressed,
		"The completed range should be visible when reopening the grid")
	game.route_view.grid.get_child(7).pressed.emit()
	check(game.map_start.text == "8마디 연습", "The selected window should advertise its exact measure")
	game.map_start.pressed.emit()
	check(game.state == game.Run.COUNT_IN and game.chart.first_measure == 7
		and game.chart.measure_count() == 1 and not game.map_panel.visible,
		"Selecting a window should practice that exact part of the original song")
	for note in game.chart.notes:
		game.judge.results[note.id] = {"accuracy":100.0,"grade":"perfect","reason":"aligned","id":note.id}
	game.complete_round()
	SolveReview.solve(game.quiz, check)
	check(game.result_map_button.visible and game.records.measure_bests("carol").has(7),
		"A single-measure practice must return to the results with locally saved map progress")
	game.result_map_button.pressed.emit()
	check(game.map_panel.visible and not game.intermission.visible, "Opening the map should leave the result ready to return")
	game.close_route_map()
	check(game.intermission.visible and not game.map_panel.visible, "Returning should restore the same results")

func test_scene() -> void:
	var game = load("res://main.tscn").instantiate()
	var record_path := "user://test-rhythm-scene-%d.cfg" % Time.get_ticks_usec()
	game.records = Records.new(record_path)
	var wallet_path := "user://test-wallet-%d.cfg" % Time.get_ticks_usec()
	game.wallet = preload("res://modes/shared/gift_wallet.gd").new(wallet_path)
	root.add_child(game)
	await process_frame
	await process_frame
	game.score_visible = false
	test_touch_menu_and_side_pads(game)
	game.start_round("practice")
	await process_frame
	check(game.chart.notes.size() == 4 and game.village.houses.size() == 4,"Playable scene must prepare one house per note")
	var village = game.village
	village.update_time(-2.0,0)
	check(village.houses[0]["node"].is_visible_in_tree(), "A tracked house must be drawn before its delivery")
	var far: Vector2 = village.target_point(0,"perfect",Vector2(720,1280))
	var first = game.chart.notes[0]
	village.update_time(first.finish,0)
	var near: Vector2 = village.target_point(0,"perfect",Vector2(720,1280))
	print("Village chimney projects from ", far, " to ", near)
	check(near.y > far.y and near.x < far.x,"Left house should advance toward screen bottom and widen out from center")
	check(near.x > 85 and near.x < 330 and near.y > 770 and near.y < 990,"Left chimney must approach its delivery area within its lane")
	village.update_time(first.finish+0.38,0)
	var landing: Vector2 = village.target_point(0,"perfect",Vector2(720,1280))
	check(landing.x > 25 and landing.y < game.track.PAD_TOP,"A moving chimney should remain above the pads through the gift flight")
	var rim: Vector2 = village.target_point(0, "okay", Vector2(720,1280))
	var snow: Vector2 = village.target_point(0, "bad", Vector2(720,1280))
	check(rim.distance_to(landing) > 3.0 and rim.distance_to(landing) < 24.0, "A near gift must aim for the rim of the same chimney")
	check(snow.y > landing.y + 20.0, "A mistimed gift should land visibly lower in the snow")
	test_touch_area(game)
	game.pause_game()
	check(not game.music.playing,"Pausing must stop the song clock")
	game.resume_game()
	check(game.judge.contacts.is_empty(),"Resuming must clear canceled touches")
	game.next_button.pressed.emit()
	check(game.state == game.Run.BRIEFING and game.briefing_song == "silent" and game.briefing_view.notes == [1, 2, 3, 4, 6]
		and game.briefing_view.rests == [2] and not game.music.playing, "After the practice song the easiest song is next, briefed before any audio")
	game.show_briefing("jingle")
	check(game.briefing_view.notes == [1, 2, 3, 4, 6, 8] and game.briefing_view.rests == [1, 2, 4],
		"The briefing must show the chart's actual notes, rests and meter")
	game.start_button.pressed.emit()
	check(game.round_id == "jingle" and game.chart.title == "징글벨" and is_equal_approx(game.elapsed, -game.chart.measure_seconds()),
		"Starting Jingle Bells should begin one measure before the first playable note")
	test_long_village(game)
	test_player_melody(game)
	test_visible_late_input(game)
	test_early_release_box(game)
	test_play_hierarchy(game)
	test_box_spacing(game)
	test_desktop_score_controls(game)
	test_last_delivery(game)
	test_excerpt_scene(game)
	await test_speed_choice(game)
	game.start_round("practice")
	var deadline := Time.get_ticks_msec() + 10500
	while game.state != game.Run.REVIEW and Time.get_ticks_msec() < deadline:
		await process_frame
	SolveReview.solve(game.quiz,check)
	check(game.state == game.Run.COMPLETE,"A complete song must reach the result screen using the audio clock")
	check(game.judge.results.size() == 4 and game.delivered == 0,"Untouched practice should have four misses and zero deliveries")
	game.queue_free()
	await create_timer(0.20).timeout
	DirAccess.remove_absolute(record_path)
	DirAccess.remove_absolute(ProjectSettings.globalize_path(wallet_path))
